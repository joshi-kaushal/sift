import { expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { createLinkApp } from '../apps/api/src/link.js'
import { createDevice, createLive, personalChange } from '@sift/whatsapp-adapter'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { activity } from '../packages/whatsapp-adapter/src/activity.js'
import { reactionCache } from '../packages/whatsapp-adapter/src/reactions.js'
import type { Message } from '@sift/shared'

const chatId = '101@lid'
const phone = '222@c.us'
const message = (fromMe: boolean, peer = chatId): Message => ({
  id: String(fromMe) + '_' + peer + '_ABC',
  chatId,
  from: fromMe ? 'me' : 'them',
  at: 1000,
  text: 'Example',
  type: 'text',
})
function observe(
  target: Message,
  fromMe = false,
  peer = chatId,
  messageId = String(target.from === 'me') + '_' + peer + '_ABC',
) {
  const state = activity()
  const event = JSON.stringify({
    session: 'default',
    event: 'message.reaction',
    payload: {
      id: String(fromMe) + '_' + peer + '_R1',
      fromMe,
      from: peer,
      to: null,
      timestamp: 2,
      reaction: { messageId, text: '👍' },
    },
  })
  expect(personalChange(event, false, state.observe)).toBe(true)
  state.decorate(target)
  return target
}
it('keeps group reactions independent across members, removal and encrypted restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sift-groups-'))
  try {
    const path = join(dir, 'reactions')
    const chatId = '123@g.us'
    const target = { ...message(true), chatId, id: 'true_123@g.us_ABC_222@c.us' }
    const cache = reactionCache('fixture', path)
    cache.bind(phone)
    const state = activity(cache, () => [phone, '444@lid'])
    function react(actor: string, text: string, timestamp: number, messageId = target.id) {
      const payload = {
        id: 'false_' + chatId + '_EV' + timestamp + '_' + actor,
        from: chatId,
        fromMe: false,
        timestamp,
        reaction: { text, messageId },
      }
      personalChange(
        JSON.stringify({ session: 'default', event: 'message.reaction', payload }),
        true,
        state.observe,
      )
    }
    react('111@lid', '👍', 1)
    react('222@lid', '👍', 2)
    react('333@lid', '👍', 3, 'true_999@g.us_ABC_222@c.us')
    state.decorate(target)
    expect(target.groupReactions).toHaveLength(2)
    react('111@lid', '', 4)
    react('111@lid', '👍', 1)
    react('222@lid', '🔥', 5, 'false_123@g.us_ABC_444@lid')
    react('333@lid', '👍', 6, 'false_123@g.us_ABC_999@lid')
    expect(readFileSync(path, 'utf8')).not.toContain(chatId)
    const live = createLive(
      'fixture',
      async () => Response.json({ id: 'true_123@g.us_REACTION_222@c.us' }),
      path,
    )
    live.bindAccount(phone)
    const input = {
      chatId,
      messageId: target.id,
      operationId: randomUUID(),
      reaction: '👍' as const,
    }
    expect(await live.react(input, () => true)).toBe(true)
    expect(await live.react(input, () => true)).toBe(false)
    const restored = createLive('fixture', fetch, path)
    restored.bindAccount(phone, '444@lid')
    const fresh: Message = { ...message(true), chatId, id: target.id }
    restored.correlate([fresh])
    expect(fresh.groupReactions).toEqual([{ actor: '222@lid', emoji: '🔥' }])
    expect(fresh.myReaction).toBe('👍')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

it('converts a reaction to my sent text from the other phone’s perspective', () => {
  expect(observe(message(true), false, chatId, 'false_999@lid_ABC').reaction).toBe('👍')
})
it('never joins a matching token across peers or the wrong sender', () => {
  expect(observe(message(true), false, '777@lid', 'false_999@lid_ABC').reaction).toBeUndefined()
  expect(observe(message(false), false, chatId, 'false_999@lid_ABC').reaction).toBeUndefined()
})
it('shows a new reaction to a sent text in merged personal history', () => {
  expect(observe(message(true, phone)).reaction).toBe('👍')
})
it('shows a contact reaction to an incoming message', () => {
  expect(observe(message(false)).reaction).toBe('👍')
})
it('shows a phone-originated reaction to an incoming message', () => {
  expect(observe(message(false), true)).toMatchObject({ myReaction: '👍' })
})

it('offers reactions on a confirmed new send before its history echo', async () => {
  const live = createLive('fixture', async (url) =>
    String(url).endsWith('/new-message-id')
      ? Response.json({ id: 'FRESH123' })
      : Response.json({ id: 'true_222@c.us_FRESH123', fromMe: true, timestamp: 5, ack: 1 }),
  )
  const sent = await live.send(
    { chatId: phone, operationId: randomUUID(), text: 'Example' },
    () => true,
  )
  expect(sent?.canReact).toBe(true)
})

it('keeps reactions when a fresh send with a phone ID returns in linked-ID history', async () => {
  const live = createLive('fixture', async () => Response.json({ id: 'true_222@c.us_R1' }))
  const fresh = { ...message(true, phone), chatId: phone }
  await live.react(
    { chatId: phone, messageId: fresh.id, reaction: '👍', operationId: randomUUID() },
    () => true,
  )
  const echoed = { ...message(true), chatId: phone }
  live.correlate([echoed])
  expect(echoed.myReaction).toBe('👍')
})

it('keeps my reaction when refreshed history switches to the chat address', async () => {
  const live = createLive('fixture', async () => Response.json({ id: 'true_222@c.us_R1' }))
  await live.react(
    { chatId, messageId: message(false, phone).id, reaction: '👍', operationId: randomUUID() },
    () => true,
  )
  const fresh = message(false)
  const other = { ...message(false, '777@lid'), chatId: '777@lid' }
  live.correlate([fresh, other])
  expect(fresh.myReaction).toBe('👍')
  expect(other.myReaction).toBeUndefined()
})

it('restores only observed reactions for the same linked account across server restarts', async ({
  onTestFinished,
}) => {
  const dir = mkdtempSync(join(tmpdir(), 'sift-restart-'))
  const path = join(dir, 'reactions')
  const now = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
  onTestFinished(() => {
    clock.mockRestore()
    rmSync(dir, { recursive: true, force: true })
  })
  const start = async (account = '900@c.us') => {
    const transport: typeof fetch = async (url) =>
      String(url).endsWith('/reaction')
        ? Response.json({ id: 'true_101@lid_' + randomUUID() })
        : Response.json([{ name: 'default', status: 'WORKING', me: { id: account } }])
    const live = createLive('fictional-key', transport, path)
    await createDevice('fictional-key', transport, live.bindAccount).status()
    return live
  }
  const read = (live: ReturnType<typeof createLive>) => {
    const item = message(false)
    live.correlate([item])
    return item.myReaction
  }
  const react = async (live: ReturnType<typeof createLive>, reaction: '👍' | '❤️' | '') => {
    await live.react(
      { chatId, messageId: message(false).id, reaction, operationId: randomUUID() },
      () => true,
    )
  }
  const first = await start()
  await react(first, '👍')
  expect(read(first)).toBe('👍')
  clock.mockReturnValue(now + 29 * 86400000)
  const restored = await start()
  expect(read(restored)).toBe('👍')
  const saved = readFileSync(path)
  for (const value of [chatId, '👍', '900@c.us', 'Example'])
    expect(saved.includes(value)).toBe(false)
  clock.mockReturnValue(now + 30 * 86400000)
  expect(read(await start())).toBeUndefined()
  const next = await start()
  await react(next, '❤️')
  expect(read(await start())).toBe('❤️')
  await react(next, '')
  expect(read(await start())).toBeUndefined()
  await react(next, '👍')
  expect(read(await start('901@c.us'))).toBeUndefined()
  await react(next, '❤️')
  next.reset()
  expect(read(await start())).toBeUndefined()
  writeFileSync(path, saved.subarray(0, saved.length - 1))
  expect(read(await start())).toBeUndefined()
})

it('binds a single reaction PUT to an exact personal history row in this login and supports removal', async () => {
  const device = {
    status: async () => 'connected' as const,
    start: vi.fn(),
    qr: vi.fn(),
    unlink: vi.fn(),
  }
  const inbox = {
    overview: async () => ({
      chats: [{ id: chatId, kind: 'personal' as const, name: 'Taylor', avatar: null, last: null }],
      next: null,
    }),
    history: async () => ({
      messages: [message(false, phone), message(true)],
      earlierUnavailable: true,
      next: null,
    }),
  }
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ id: 'true_222@c.us_R1' }))
    .mockResolvedValueOnce(Response.json({ id: 'true_222@c.us_R2' }))
  const app = request(
    createLinkApp(
      device,
      { setup: async () => false, authenticate: async () => true },
      Date.now,
      inbox,
      createLive('fixture', transport),
    ),
  )
  const headers = { Host: 'localhost:3120', Origin: 'http://localhost:3120', 'X-Sift': 'pairing' }
  const login = async () => {
    const result = await app
      .post('/api/link/login')
      .set(headers)
      .send({ passphrase: 'fictional testing only' })
      .expect(200)
    return { ...headers, Cookie: result.headers['set-cookie'][0].split(';')[0] }
  }
  const input = {
    chatId,
    messageId: message(false, phone).id,
    reaction: '❤️',
    operationId: randomUUID(),
  }
  await app.post('/api/link/reaction').set(headers).send(input).expect(401)
  const auth = await login()
  const react = (data: object) => app.post('/api/link/reaction').set(auth).send(data)
  const history = () => app.post('/api/link/history').set(auth).send({ chatId }).expect(200)
  await app.get('/api/link/personal').set(auth).expect(200)
  await react(input).expect(403)
  const page = await history()
  expect(page.body.messages.every((m: Message) => m.canReact)).toBe(true)
  await app
    .post('/api/link/reaction')
    .set(await login())
    .send(input)
    .expect(403)
  await react({ ...input, chatId: '123@g.us' }).expect(403)
  await react({ ...input, reaction: 'a message' }).expect(400)
  await react({ ...input, messageId: 'true_222@c.us_UNKNOWN' }).expect(403)
  expect(transport).not.toHaveBeenCalled()
  await react(input).expect(200)
  await react(input).expect(409)
  expect(transport).toHaveBeenCalledOnce()
  const [url, init] = transport.mock.calls[0]
  expect(String(url)).toBe('http://sift-gateway:3000/api/reaction')
  expect(init?.method).toBe('PUT')
  expect(JSON.parse(String(init?.body))).toEqual({
    session: 'default',
    messageId: input.messageId,
    reaction: '❤️',
  })
  expect((await history()).body.messages[0].myReaction).toBe('❤️')
  await react({ ...input, reaction: '', operationId: randomUUID() }).expect(200)
  expect((await history()).body.messages[0].myReaction).toBeUndefined()
  expect(JSON.parse(String(transport.mock.calls[1][1]?.body)).reaction).toBe('')
  transport
    .mockResolvedValueOnce(Response.json({ id: 'FRESH123' }))
    .mockResolvedValueOnce(
      Response.json({ id: 'true_101@lid_FRESH123', timestamp: 10, fromMe: true, ack: 1 }),
    )
    .mockResolvedValueOnce(Response.json({ id: 'true_101@lid_R3' }))
  const fresh = await app
    .post('/api/link/text')
    .set(auth)
    .send({ chatId, operationId: randomUUID(), text: 'New text' })
    .expect(200)
  await react({ ...input, messageId: fresh.body.id, operationId: randomUUID() }).expect(200)
  expect(JSON.parse(String(transport.mock.calls.at(-1)?.[1]?.body)).messageId).toBe(
    'true_101@lid_FRESH123',
  )
})

it('does not replay a reaction after a dropped response', async () => {
  const transport = vi.fn<typeof fetch>().mockRejectedValue(new Error('disconnected'))
  const live = createLive('fixture', transport)
  const input = {
    chatId,
    messageId: message(true).id,
    reaction: '👍' as const,
    operationId: randomUUID(),
  }
  await expect(live.react(input, () => true)).rejects.toThrow()
  expect(await live.react(input, () => true)).toBe(false)
  expect(transport).toHaveBeenCalledOnce()
})

it('allows complete emoji sequences and removal but never arbitrary reaction text', async () => {
  const { allowedReactions } = await import('../apps/api/src/emoji.js')
  for (const symbol of ['', '👋🏾', '🥑', '🏳️‍🌈', '👨‍👩‍👧‍👦']) expect(allowedReactions.has(symbol)).toBe(true)
  for (const invalid of ['Hello', '🔥🔥', '🏻', '<img>'])
    expect(allowedReactions.has(invalid)).toBe(false)
})
