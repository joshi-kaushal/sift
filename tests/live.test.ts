import { randomUUID } from 'node:crypto'
import { it, expect, vi } from 'vitest'
import { createLive, personalChange } from '@sift/whatsapp-adapter'
import type { Message } from '@sift/shared'
import request from 'supertest'
import { createLinkApp } from '../apps/api/src/link.js'

const chatId = '999@lid'
const token = 'TEST123456'
const input = { chatId, text: 'Test message only', operationId: randomUUID() }
const sample = { id: 'true_111@c.us_' + token, fromMe: true, timestamp: 1800000000, ack: 1 }

it('accepts only default session message changes and suppresses group and Status events', () => {
  const event = (from: string, extra = {}) =>
    JSON.stringify({
      session: 'default',
      event: 'message.any',
      payload: { id: 'abc', from, fromMe: false, ...extra },
    })
  expect(personalChange(event(chatId))).toBe(true)
  expect(personalChange(event(chatId, { isGroupStatus: true }))).toBe(false)
  expect(personalChange(event('status@broadcast'))).toBe(false)
  expect(personalChange(event('1@g.us'))).toBe(false)
  expect(personalChange(event(chatId, { fromMe: true, to: '1@g.us' }))).toBe(false)
  expect(personalChange(event(chatId).replace('default', 'other'))).toBe(false)
  expect(personalChange('bad JSON')).toBe(false)
})

it('keeps an ambiguous POST single and correlates a phone-number echo in a merged LID chat by ID only', async () => {
  let posts = 0
  const live = createLive('test', async (url, init) => {
    if (String(url).endsWith('new-message-id')) return Response.json({ id: token })
    expect(String(url)).toMatch(/\/api\/sendText$/)
    expect(JSON.parse(String(init?.body))).toMatchObject({
      id: token,
      chatId,
      linkPreview: false,
      text: input.text,
    })
    posts++
    throw new Error('lost response')
  })
  await expect(live.send(input, () => true)).rejects.toThrow()
  expect(await live.send(input, () => true)).toBeNull()
  const messages: Message[] = [sample.id, 'other'].map((id) => ({
    id,
    chatId,
    from: 'me',
    at: 1,
    text: input.text,
    type: 'text',
  }))
  live.correlate(messages)
  expect(messages[0]).toMatchObject({ operationId: input.operationId })
  expect(messages[1]).not.toHaveProperty('operationId')
  expect(posts).toBe(1)
})

it('does not dispatch if the session expires while reserving an ID', async () => {
  const transport = vi.fn(async () => Response.json({ id: token }))
  expect(await createLive('test', transport).send(input, () => false)).toBeNull()
  expect(transport).toHaveBeenCalledTimes(1)
})

it('requires owner access and a previously listed, opened personal thread for a text send', async () => {
  const device = {
    status: vi.fn(async () => 'connected' as const),
    start: vi.fn(),
    qr: vi.fn(),
    unlink: vi.fn(),
  }
  const owner = { setup: async () => false, authenticate: async () => true }
  const inbox = {
    overview: async () => ({
      chats: [{ id: chatId, name: 'Test', kind: 'personal' as const, avatar: null, last: null }],
      next: null,
    }),
    history: async () => ({ messages: [], next: null, earlierUnavailable: false }),
  }
  const transport = vi.fn(async (url: Parameters<typeof fetch>[0]) =>
    Response.json(String(url).endsWith('new-message-id') ? { id: token } : sample),
  )
  const app = request(createLinkApp(device, owner, Date.now, inbox, createLive('test', transport)))
  const headers = { Host: 'localhost:3120', Origin: 'http://localhost:3120', 'X-Sift': 'pairing' }
  await app.get('/api/link/changes').set(headers).expect(401)
  await app.post('/api/link/text').set(headers).send(input).expect(401)
  const login = await app
    .post('/api/link/login')
    .set(headers)
    .send({ passphrase: 'fictional test passphrase' })
    .expect(200)
  const auth = { ...headers, Cookie: login.headers['set-cookie'][0].split(';')[0] }
  const send = (data: object) => app.post('/api/link/text').set(auth).send(data)
  await send({ ...input, chatId: '123@g.us' }).expect(400)
  await send(input).expect(403)
  await app.get('/api/link/personal').set(auth).expect(200)
  await send(input).expect(403)
  await app.post('/api/link/history').set(auth).send({ chatId }).expect(200)
  expect(transport).not.toHaveBeenCalled()
  const result = await send({ ...input, text: '😀'.repeat(2048) }).expect(200)
  expect(result.body).toMatchObject({ operationId: input.operationId, id: sample.id, from: 'me' })
  await send(input).expect(502)
  expect(transport).toHaveBeenCalledTimes(2)
})
