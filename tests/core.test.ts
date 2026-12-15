import { describe, it, expect } from 'vitest'
import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { chatsSchema, mergeMessages, messageSchema, sendSchema, type Message } from '@sift/shared'
import { mockAdapter } from '@sift/whatsapp-adapter'
import { createApp } from '../apps/api/src/app.js'
const now = () => Date.UTC(2026, 11, 15, 12)
const chatId = 'maya@demo'
const message: Message = { id: 'z', at: now(), type: 'text', chatId, text: 'Hello', from: 'me' }
describe('contracts', () => {
  it('keeps opaque ids and validates payloads', () => {
    expect(messageSchema.parse(message)).toEqual(message)
    expect(messageSchema.safeParse({ ...message, chatId: 123 }).success).toBe(false)
    expect(sendSchema.safeParse({ chatId, operationId: randomUUID(), text: '  ' }).success).toBe(
      false,
    )
  })
  it('merges overlap and preserves repeated texts and stable timestamp ties', () => {
    const previous = { ...message, at: now() - 1, id: 'previous' }
    const next = { ...message, id: 'a' }
    expect(mergeMessages([message, previous], [next, message])).toEqual([previous, next, message])
  })
})
describe('fictional gateway', () => {
  it('pages by id while the head changes', async () => {
    const mock = mockAdapter(now)
    const page = await mock.history(chatId, 4)
    await mock.send({ chatId, text: 'Hi', operationId: randomUUID() })
    const older = await mock.history(chatId, 2, page.next!)
    expect(older.messages).toHaveLength(2)
    const combined = mergeMessages(older.messages, page.messages)
    expect(combined).toEqual((await mock.history(chatId, 7)).messages.slice(0, -1))
    expect((await mock.history(chatId, 50)).earlierUnavailable).toBe(true)
  })
  it('applies read receipts only to targeted IDs, once', async () => {
    const adapter = mockAdapter(now)
    const group = 'coffee@g'
    const ids = (await adapter.history(group, 1)).messages.map((m) => m.id)
    expect((await adapter.read(group, ids)).unread).toBe(299)
    expect((await adapter.read(group, ids)).unread).toBe(299)
    expect((await adapter.read(chatId, ids)).unread).toBeUndefined()
  })
})
describe('mock REST', () => {
  it('returns health and ordered validated chat summaries', async () => {
    const app = createApp(mockAdapter(now))
    await request(app).get('/api/health').expect(200, { mode: 'mock', status: 'ready' })
    const result = await request(app)
      .get('/api/chats')
      .expect('Cache-Control', 'no-store')
      .expect(200)
    const chats = chatsSchema.parse(result.body)
    expect(chats[0].kind).toBe('group')
    expect(chats.find((c) => c.id === chatId)?.unread).toBeUndefined()
  })
  it('rejects invalid requests and unknown resources', async () => {
    const app = createApp(mockAdapter(now))
    await request(app).get('/api/chats/not-found/messages').expect(404)
    await request(app).get('/api/chats/maya%40demo/messages?limit=-1').expect(400)
    await request(app).post('/api/chats/maya%40demo/read').send({ ids: [] }).expect(400)
    await request(app).post('/api/messages/text').send({ text: 'Hi' }).expect(400)
    await request(app)
      .post('/api/messages/text')
      .send({ text: 'a'.repeat(40000) })
      .expect(413)
  })
  it('accepts a single operation once and rejects conflicting reuse', async () => {
    const app = createApp(mockAdapter(now))
    const input = { chatId, text: 'hello 👋', operationId: randomUUID() }
    const post = (data: typeof input) => request(app).post('/api/messages/text').send(data)
    const res = await post(input).expect(200)
    await post(input).expect(200, res.body)
    await post({ ...input, text: 'changed' }).expect(409)
    const page = await request(app).get('/api/chats/maya%40demo/messages?limit=2').expect(200)
    expect(page.body.messages[1].text).toBe(input.text)
    expect(page.body.messages[0].text).not.toBe(input.text)
  })
})
