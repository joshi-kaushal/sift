import { it, expect, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomBytes } from 'node:crypto'
import request from 'supertest'
import { generateVAPIDKeys } from 'web-push'
import { createInbox, createLive } from '@sift/whatsapp-adapter'
import { createPush, pushProvider, validSubscription } from '../apps/api/src/push.js'
import { createLinkApp } from '../apps/api/src/link.js'

const sockets = vi.hoisted(() => [] as EventEmitter[])
vi.mock('ws', async () => {
  const { EventEmitter } = await import('node:events')
  return {
    default: class extends EventEmitter {
      constructor() {
        super()
        sockets.push(this)
      }
      terminate() {
        this.emit('close')
      }
      ping() {}
    },
  }
})
const subscription = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/fictional',
  keys: { p256dh: generateVAPIDKeys().publicKey, auth: randomBytes(16).toString('base64url') },
}
const personal = { subscription, personal: true, group: false, preview: false }
const fixture = {
  publicKey: generateVAPIDKeys().publicKey,
  send: vi.fn<(target: unknown, payload: string) => Promise<void>>().mockResolvedValue(undefined),
}
const device = {
  status: async () => 'connected' as const,
  start: vi.fn(),
  qr: vi.fn(),
  unlink: vi.fn(),
}
const chat = '111@lid'
const club = '123@g.us'
const now = 1700000000000
const incoming = (token: string, from = chat) => ({
  id: 'false_' + from + '_' + token + (from === club ? '_999@lid' : ''),
  from,
  fromMe: false,
  body: 'Private fictional content',
  timestamp: now / 1000,
  hasMedia: false,
})
it('keeps signing keys stable and rejects arbitrary endpoints and malformed points', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'sift-push-')), 'key')
  expect(pushProvider(undefined, path)).toBeUndefined()
  const first = pushProvider('https://example.org/contact', path)!
  expect(first.publicKey).toBe(pushProvider('https://example.org/contact', path)?.publicKey)
  expect(readFileSync(path, 'utf8')).not.toContain('example.org')
  expect(validSubscription(subscription)).toBe(true)
  for (const endpoint of [
    'https://127.0.0.1/a',
    'https://fcm.googleapis.com.attacker.invalid/a',
    'http://web.push.apple.com/a',
    'https://example.org@web.push.apple.com/a',
    'https://fcm.googleapis.com:7777/a',
  ])
    expect(validSubscription({ ...subscription, endpoint })).toBe(false)
  expect(
    validSubscription({ ...subscription, keys: { ...subscription.keys, p256dh: 'a'.repeat(87) } }),
  ).toBe(false)
})

it('sends only verified fresh arrivals, honors quiet chats, redacts by default and stops at expiry', async () => {
  vi.useFakeTimers()
  const provider = { ...fixture, send: vi.fn<typeof fixture.send>().mockResolvedValue(undefined) }
  const live = createLive('fixture')
  let row = incoming('A')
  const inbox = createInbox('fixture', async () =>
    Response.json([{ id: row.from, name: 'Sky', lastMessage: row }]),
  )
  let open = false,
    valid = true
  const push = createPush(
    provider,
    device,
    inbox,
    live,
    () => valid,
    () => open,
    () => now,
  )
  const tick = async () => vi.advanceTimersByTimeAsync(800)
  try {
    push.save('phone', personal)
    const socket = sockets.at(-1)!
    const emit = (item: typeof row, event = 'message.any') => {
      row = item
      socket.emit(
        'message',
        Buffer.from(JSON.stringify({ session: 'default', event, payload: item })),
        false,
      )
    }
    emit({ ...incoming('B'), fromMe: true })
    emit({ ...incoming('C'), timestamp: now / 1000 - 100 })
    emit(incoming('D'), 'message.ack')
    emit(incoming('E', club))
    await tick()
    expect(provider.send).not.toHaveBeenCalled()
    emit(incoming('F'))
    emit(incoming('F'))
    await tick()
    expect(provider.send).toHaveBeenCalledTimes(1)
    expect(JSON.parse(provider.send.mock.calls[0][1])).toEqual({
      kind: 'personal',
      title: 'Sift',
      body: 'New personal message',
    })
    emit(incoming('F'))
    await tick()
    open = true
    emit(incoming('G'))
    await tick()
    open = false
    emit(incoming('H'))
    live.preferences.change({ chatId: chat, setting: 'muted', enabled: true })
    await tick()
    live.preferences.change({ chatId: chat, setting: 'muted', enabled: false })
    live.preferences.change({ chatId: chat, setting: 'archived', enabled: true })
    emit(incoming('I'))
    await tick()
    expect(provider.send).toHaveBeenCalledTimes(1)
    push.save('phone', { ...personal, personal: false, group: true, preview: true })
    emit(incoming('J', club))
    await tick()
    expect(JSON.parse(provider.send.mock.calls[1][1])).toEqual({
      kind: 'group',
      title: 'Sky',
      body: row.body,
    })
    emit(incoming('K', club))
    valid = false
    await tick()
    expect(provider.send).toHaveBeenCalledTimes(2)
    expect(push.status('phone').group).toBe(false)
  } finally {
    push.revoke('phone')
    vi.useRealTimers()
  }
})
it('requires an owner, never returns the subscription, and closes the listener on sign-out', async () => {
  const live = createLive('fixture')
  const app = request(
    createLinkApp(
      device,
      { setup: async () => false, authenticate: async () => true },
      Date.now,
      createInbox('fixture'),
      live,
      undefined,
      undefined,
      undefined,
      fixture,
    ),
  )
  const headers = { Host: 'localhost:3120', Origin: 'http://localhost:3120', 'X-Sift': 'pairing' }
  const path = '/api/link/notifications'
  await app.get(path).set(headers).expect(401)
  await app.post(path).set(headers).send(personal).expect(401)
  const login = await app
    .post('/api/link/login')
    .set(headers)
    .send({ passphrase: 'fictional testing only' })
  const auth = { ...headers, Cookie: login.headers['set-cookie'][0].split(';')[0] }
  const count = sockets.length
  const status = await app.get(path).set(auth).expect(200)
  expect(status.body).toMatchObject({ personal: false, group: false, preview: false })
  expect(sockets).toHaveLength(count)
  await app
    .post(path)
    .set(auth)
    .send({ ...personal, subscription: undefined })
    .expect(400)
  const result = await app.post(path).set(auth).send(personal).expect(200)
  expect(result.body.personal).toBe(true)
  expect(result.text).not.toContain(subscription.endpoint)
  expect(sockets).toHaveLength(count + 1)
  const closed = vi.fn()
  sockets.at(-1)!.on('close', closed)
  await app.post('/api/link/signout').set(auth).send({}).expect(200)
  expect(closed).toHaveBeenCalledOnce()
})
