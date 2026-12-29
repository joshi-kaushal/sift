import { it, expect, vi } from 'vitest'
import request from 'supertest'
import { createLinkApp } from '../apps/api/src/link.js'
import { createDevice, createLive } from '@sift/whatsapp-adapter'
import type { Chat, Message } from '@sift/shared'
import { EventEmitter } from 'node:events'
import { setImmediate } from 'node:timers/promises'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const sockets = vi.hoisted(
  () => [] as { url: string; options: { followRedirects: boolean }; events: EventEmitter }[],
)
vi.mock('ws', async () => {
  const { EventEmitter } = await import('node:events')
  return {
    default: class Socket extends EventEmitter {
      constructor(url: string, options: { followRedirects: boolean }) {
        super()
        sockets.push({ url, options, events: this })
      }
      ping() {}
      terminate() {
        this.emit('close')
      }
    },
  }
})

it('requires a gateway pong after upgrade and discards rejected sockets without reporting readiness', () => {
  const notify = vi.fn()
  const closed = vi.fn()
  const live = createLive('synthetic+key')
  const first = live.subscribe(notify, closed)
  const socket = sockets[0]
  expect(new URL(socket.url).host).toBe('sift-gateway:3000')
  expect(new URL(socket.url).searchParams.get('x-api-key')).toBe('synthetic+key')
  expect(socket.options.followRedirects).toBe(false)
  socket.events.emit('open')
  socket.events.emit('close', 1008)
  expect(closed).toHaveBeenCalledOnce()
  expect(notify).not.toHaveBeenCalled()
  first()
  const stop = live.subscribe(notify, closed)
  const next = sockets[1].events
  next.emit('open')
  next.emit('pong')
  next.emit('pong')
  expect(notify).toHaveBeenCalledExactlyOnceWith('ready')
  next.emit(
    'message',
    Buffer.from(
      JSON.stringify({
        event: 'message.any',
        session: 'default',
        payload: { from: '123@lid', body: 'fixture' },
      }),
    ),
    false,
  )
  expect(notify.mock.calls).toEqual([['ready'], ['refresh']])
  stop()
})

it('uses the same private Railway gateway for REST and updates and rejects unknown networks', async () => {
  vi.stubEnv('SIFT_GATEWAY_NETWORK', 'railway')
  try {
    await createDevice('fixture', async (url, init) => {
      expect(String(url)).toBe('http://sift-gateway.railway.internal:3000/api/sessions?all=true')
      expect(init?.redirect).toBe('error')
      return Response.json([])
    }).status()
    const stop = createLive('fixture').subscribe(vi.fn(), vi.fn())
    const socket = sockets.at(-1)!
    stop()
    expect(new URL(socket.url).origin).toBe('ws://sift-gateway.railway.internal:3000')
    vi.stubEnv('SIFT_GATEWAY_NETWORK', 'render')
    vi.stubEnv('SIFT_GATEWAY_HOST', 'sift-gateway-ab1c')
    await createDevice('fixture', async (url, init) => {
      expect(String(url)).toBe('http://sift-gateway-ab1c:3000/api/sessions?all=true')
      expect(init?.redirect).toBe('error')
      return Response.json([])
    }).status()
    const renderStop = createLive('fixture').subscribe(vi.fn(), vi.fn())
    const renderSocket = sockets.at(-1)!
    renderStop()
    expect(new URL(renderSocket.url).origin).toBe('ws://sift-gateway-ab1c:3000')
    vi.stubEnv('SIFT_GATEWAY_HOST', 'evil.example.org')
    expect(() => createLive('fixture')).toThrow('Invalid gateway host')
    vi.stubEnv('SIFT_GATEWAY_NETWORK', 'other.invalid')
    expect(() => createLive('fixture')).toThrow('Invalid gateway network')
  } finally {
    vi.unstubAllEnvs()
  }
})

it('refreshes both reactions on a sent bubble from GOWS events and removes them independently', () => {
  const live = createLive('fixture', async () => Response.json({ pn: null }))
  const notify = vi.fn()
  const stop = live.subscribe(notify, vi.fn())
  const socket = sockets.at(-1)!
  expect(new URL(socket.url).searchParams.getAll('events')).toContain('message.reaction')
  const target: Message = {
    id: 'true_123@lid_X',
    chatId: '123@lid',
    type: 'text',
    text: 'Sample',
    at: 1000,
    from: 'me',
  }
  function change(own: boolean, text: string, timestamp: number) {
    socket.events.emit(
      'message',
      Buffer.from(
        JSON.stringify({
          event: 'message.reaction',
          session: 'default',
          payload: {
            fromMe: own,
            from: '123@lid',
            to: null,
            id: String(own) + '_123@lid_R' + timestamp,
            timestamp,
            reaction: { text, messageId: own ? target.id : 'false_456@lid_X' },
          },
        }),
      ),
      false,
    )
    live.correlate([target])
  }
  try {
    change(false, '🎉', 1)
    change(true, '❤️', 2)
    expect(target).toMatchObject({ reaction: '🎉', myReaction: '❤️', canReact: true })
    change(false, '', 3)
    expect(target.reaction).toBeUndefined()
    expect(target.myReaction).toBe('❤️')
    change(true, '', 4)
    expect(target.myReaction).toBeUndefined()
    expect(notify.mock.calls).toEqual(Array(4).fill(['refresh']))
  } finally {
    stop()
  }
})

it('restores both actors after stream closure and restart without reviving a removed reaction', async ({
  onTestFinished,
}) => {
  const dir = mkdtempSync(join(tmpdir(), 'sift-events-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  const start = () => {
    const live = createLive(
      'fictional',
      async () => Response.json({ lid: '101@lid', pn: '222@c.us' }),
      join(dir, 'cache'),
    )
    live.bindAccount('999@lid')
    return live
  }
  const row = {
    id: 'true_222@c.us_X',
    chatId: '222@c.us',
    type: 'text',
    text: 'Sample',
    at: 1,
    from: 'me',
  } as const
  const read = (live: ReturnType<typeof start>) => {
    const current: Message = { ...row }
    live.correlate([current])
    return [current.reaction, current.myReaction]
  }
  async function receive(
    live: ReturnType<typeof start>,
    own: boolean,
    text: string,
    timestamp: number,
  ) {
    const stop = live.subscribe(vi.fn(), vi.fn())
    try {
      const peer = '101@lid'
      const payload = {
        id: String(own) + '_' + peer + '_R' + timestamp,
        fromMe: own,
        from: peer,
        timestamp,
        reaction: { text, messageId: own ? 'true_101@lid_X' : 'false_999@lid_X' },
      }
      sockets
        .at(-1)!
        .events.emit(
          'message',
          Buffer.from(JSON.stringify({ session: 'default', event: 'message.reaction', payload })),
          false,
        )
      await setImmediate()
    } finally {
      stop()
    }
  }
  const first = start()
  await receive(first, false, '🔥', 1)
  await receive(first, true, '👍', 2)
  expect(read(first)).toEqual(['🔥', '👍'])
  const restored = start()
  expect(read(restored)).toEqual(['🔥', '👍'])
  await receive(restored, false, '', 3)
  const final = start()
  await receive(final, false, '🔥', 1)
  expect(read(final)).toEqual([undefined, '👍'])
})

it('shows arrivals on reopening the inbox with push off and no browser listening', async () => {
  const start = sockets.length
  const live = createLive('fixture')
  const device = createDevice(
    'fixture',
    async () => Response.json([{ name: 'default', status: 'WORKING', me: { id: '100@c.us' } }]),
    live.bindAccount,
  )
  const chatId = '101@lid'
  const last: Message = {
    id: 'false_101@lid_FIRST',
    chatId,
    from: 'them',
    type: 'text',
    at: 100000,
    text: 'Fixture',
  }
  const chat: Chat = {
    id: chatId,
    kind: 'personal',
    name: 'Jordan',
    avatar: null,
    last: { ...last },
  }
  const inbox = {
    overview: async () => ({ chats: [chat], next: null }),
    history: async () => ({ messages: [last], next: null, earlierUnavailable: false }),
  }
  const app = request(
    createLinkApp(
      device,
      { setup: async () => false, authenticate: async () => true },
      Date.now,
      inbox,
      live,
    ),
  )
  const headers = { Host: 'localhost:3120', Origin: 'http://localhost:3120', 'X-Sift': 'pairing' }
  const login = await app
    .post('/api/link/login')
    .set(headers)
    .send({ passphrase: 'fictional testing only' })
    .expect(200)
  const auth = { ...headers, Cookie: login.headers['set-cookie'][0].split(';')[0] }
  await app.get('/api/link/session').set(auth).expect(200)
  const closeInbox = live.subscribe(vi.fn(), vi.fn(), true)
  closeInbox()
  const incoming = Buffer.from(
    JSON.stringify({
      session: 'default',
      event: 'message.any',
      payload: { id: last.id, from: chatId, fromMe: false, timestamp: 100 },
    }),
  )
  for (const socket of sockets.slice(start)) socket.events.emit('message', incoming, false)
  const closeAgain = live.subscribe(vi.fn(), vi.fn(), true)
  try {
    await app.get('/api/link/session').set(auth).expect(200)
    const list = await app.get('/api/link/personal').set(auth).expect(200)
    const history = await app.post('/api/link/history').set(auth).send({ chatId }).expect(200)
    expect([list.body.chats[0].newInSift, history.body.messages[0].newInSift]).toEqual([1, true])
    expect(history.body.arrivals.count).toBe(1)
    expect(list.body.counts.personal).toBe(1)
    expect(sockets.length - start).toBe(3)
  } finally {
    closeAgain()
    live.reset()
  }
})

it('reconnects the arrival listener and stops it on account change or unlink', () => {
  vi.useFakeTimers()
  const live = createLive('fixture')
  const start = sockets.length
  try {
    live.bindAccount('100@c.us')
    live.trackArrivals()
    const socket = sockets.at(-1)!
    expect(new URL(socket.url).searchParams.getAll('events')).toEqual([
      'message.any',
      'message.revoked',
    ])
    socket.events.emit('close')
    vi.advanceTimersByTime(5000)
    expect(sockets.length - start).toBe(2)
    const feed = sockets.at(-1)!.events
    const payload = {
      id: 'false_123@g.us_X_321@lid',
      from: '123@g.us',
      fromMe: false,
      timestamp: 100,
    }
    const incoming = Buffer.from(
      JSON.stringify({ session: 'default', event: 'message.any', payload }),
    )
    feed.emit('message', incoming, false)
    expect(live.unreadChats().group).toBe(1)
    live.bindAccount('102@c.us')
    feed.emit('message', incoming, false)
    expect(live.unreadChats().group).toBe(0)
    live.trackArrivals()
    sockets.at(-1)!.events.emit('close')
    live.reset()
    vi.advanceTimersByTime(5000)
    expect(sockets.length - start).toBe(3)
  } finally {
    live.reset()
    vi.useRealTimers()
  }
})

it('clears the chat badge at the latest message while sending only visible receipts', async () => {
  const transport = vi.fn<typeof fetch>().mockResolvedValue(Response.json({}))
  const live = createLive('fixture', transport)
  const stop = live.subscribe(vi.fn(), vi.fn())
  const chatId = '101@lid'
  const messages: Message[] = ['FIRST', 'LAST'].map((token, i) => ({
    id: 'false_101@lid_' + token,
    chatId,
    from: 'them',
    type: 'text',
    text: 'Fixture',
    receiptEligible: true,
    at: (100 + i) * 1000,
  }))
  try {
    for (const m of messages)
      sockets.at(-1)!.events.emit(
        'message',
        Buffer.from(
          JSON.stringify({
            session: 'default',
            event: 'message.any',
            payload: { id: m.id, from: chatId, fromMe: false, timestamp: m.at / 1000 },
          }),
        ),
        false,
      )
    live.correlate(messages)
    expect(live.unreadChats().personal).toBe(1)
    const latest = messages[1].id
    const snapshot = live.arrivals(chatId)!
    expect(snapshot.count).toBe(2)
    const input = { chatId, latest, ids: [latest], receipts: true, through: snapshot.through }
    expect(await live.viewed({ ...input, latest: 'stale' }, messages)).toBeNull()
    expect(await live.viewed({ ...input, through: snapshot.through + 1 }, messages)).toBeNull()
    expect(live.arrivals(chatId)).toEqual(snapshot)
    const result = await live.viewed(input, messages.slice(-1))
    expect(result?.remaining).toBe(0)
    expect(live.unreadChats().personal).toBe(0)
    expect(JSON.parse(String(transport.mock.calls[0][1]?.body)).messageIds).toEqual([latest])
    sockets.at(-1)!.events.emit(
      'message',
      Buffer.from(
        JSON.stringify({
          session: 'default',
          event: 'message.any',
          payload: { id: 'false_101@lid_NEXT', from: chatId, fromMe: false, timestamp: 102 },
        }),
      ),
      false,
    )
    const local = { ...input, ids: [], receipts: false }
    expect((await live.viewed(local, messages))?.remaining).toBe(1)
    expect(
      (await live.viewed({ ...local, through: live.arrivals(chatId)!.through }, messages))
        ?.remaining,
    ).toBe(0)
    expect(transport).toHaveBeenCalledTimes(1)
  } finally {
    stop()
  }
})

it('reconciles phone edits and revocations without reviving an old bubble or sending a receipt', async () => {
  const transport = vi.fn<typeof fetch>()
  const live = createLive('fixture', transport)
  const stop = live.subscribe(vi.fn(), vi.fn())
  const peer = '101@lid'
  const event = { id: 'false_101@lid_EVENT', from: peer, fromMe: false, timestamp: 200 }
  const original: Message = {
    id: 'false_101@lid_FIRST',
    chatId: peer,
    text: 'Before',
    from: 'them',
    type: 'text',
    at: 1000,
    receiptEligible: true,
  }
  const emit = (event: string, payload: object) =>
    sockets
      .at(-1)!
      .events.emit(
        'message',
        Buffer.from(JSON.stringify({ session: 'default', event, payload })),
        false,
      )
  try {
    emit('message.any', { ...event, id: original.id })
    emit('message.edited', { ...event, editedMessageId: 'FIRST', body: 'After' })
    const page = [{ ...original }]
    live.correlate(page)
    expect(page[0]).toMatchObject({ edited: true, text: 'After' })
    expect(live.unreadChats().personal).toBe(1)
    emit('message.revoked', { after: event, revokedMessageId: 'FIRST' })
    live.correlate(page)
    expect(page[0].deleted).toBe(true)
    expect(live.unreadChats().personal).toBe(0)
    expect(
      await live.viewed({ chatId: peer, latest: original.id, ids: [original.id], receipts: true }, [
        original,
      ]),
    ).toBeNull()
    expect(transport).not.toHaveBeenCalled()
    live.reset()
    expect(live.deleted(original.id)).toBe(false)
  } finally {
    stop()
  }
})

it('matches a first read event across verified addresses without inferring reads from the next text', async () => {
  const phone = '123@c.us'
  const lid = '101@lid'
  const transport = vi.fn<typeof fetch>(async () => Response.json({ lid, pn: phone }))
  const live = createLive('fixture', transport)
  const stop = live.subscribe(vi.fn(), vi.fn())
  const socket = sockets.at(-1)!.events
  const item = (peer: string, token: string): Message => ({
    id: 'true_' + peer + '_' + token,
    chatId: peer,
    from: 'me',
    type: 'text',
    at: 1000,
    text: 'Test',
    delivery: 'delivered',
  })
  const statuses = () => {
    const rows = [item(phone, 'FIRST'), item(lid, 'SECOND'), item('888@c.us', 'FIRST')]
    live.correlate(rows)
    return rows.map((m) => m.delivery)
  }
  const read = (peer: string, token: string) => {
    socket.emit(
      'message',
      Buffer.from(
        JSON.stringify({
          session: 'default',
          event: 'message.ack',
          payload: {
            id: 'true_' + peer + '_' + token,
            fromMe: true,
            from: peer,
            to: null,
            ack: 3,
            ackName: 'READ',
          },
        }),
      ),
      false,
    )
  }
  try {
    read(lid, 'SECOND')
    await setImmediate()
    expect(statuses()).toEqual(['delivered', 'read', 'delivered'])
    read('999@lid', 'FIRST')
    await setImmediate()
    expect(statuses()).toEqual(['delivered', 'read', 'delivered'])
    read(lid, 'FIRST')
    await setImmediate()
    expect(statuses()).toEqual(['read', 'read', 'delivered'])
    expect(transport.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true)
    live.reset()
    transport.mockClear()
    read(lid, 'FIRST')
    read(lid, 'SECOND')
    expect(transport).toHaveBeenCalledTimes(1)
    live.reset()
    await setImmediate()
    expect(statuses()).toEqual(['delivered', 'delivered', 'delivered'])
  } finally {
    stop()
  }
})

it('matches a linked-ID reaction to fresh phone-addressed history only with a confirmed mapping', async () => {
  const phone = '101@c.us'
  const lid = '202@lid'
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ lid, pn: phone }))
    .mockResolvedValueOnce(Response.json({ lid: '999@lid', pn: phone }))
    .mockResolvedValueOnce(Response.json({ lid, pn: phone }))
  const live = createLive('fixture', transport)
  const notify = vi.fn()
  const stop = live.subscribe(notify, vi.fn())
  const socket = sockets.at(-1)!
  const sent: Message = {
    id: 'true_101@c.us_ABC',
    chatId: phone,
    at: 1000,
    type: 'text',
    text: 'New text',
    from: 'me',
  }
  const other: Message = { ...sent, chatId: '303@c.us', id: 'true_303@c.us_ABC' }
  const received: Message = { ...sent, id: 'false_101@c.us_ABC', from: 'them' }
  async function emit(text: string, ts: number, own = false) {
    socket.events.emit(
      'message',
      Buffer.from(
        JSON.stringify({
          event: 'message.reaction',
          session: 'default',
          payload: {
            fromMe: own,
            from: lid,
            to: null,
            id: String(own) + '_' + lid + '_R' + ts,
            timestamp: ts,
            reaction: { text, messageId: own ? 'false_202@lid_ABC' : 'false_999@lid_ABC' },
          },
        }),
      ),
      false,
    )
    await setImmediate()
    live.correlate([sent, other, received])
  }
  try {
    await emit('🔥', 1)
    expect(sent.reaction).toBe('🔥')
    expect(other.reaction).toBeUndefined()
    expect(received.reaction).toBeUndefined()
    expect(transport.mock.calls[0][0]).toBe('http://sift-gateway:3000/api/default/lids/202%40lid')
    await emit('😂', 2)
    expect(sent.reaction).toBe('🔥')
    await emit('❤️', 3, true)
    expect(received.myReaction).toBe('❤️')
    expect(sent.myReaction).toBeUndefined()
  } finally {
    stop()
  }
})
