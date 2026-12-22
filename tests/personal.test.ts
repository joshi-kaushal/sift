import { it, expect, vi } from 'vitest'
import request from 'supertest'
import { createInbox } from '@sift/whatsapp-adapter'
import { createLinkApp } from '../apps/api/src/link.js'
const chatId = '111@lid'
const message = {
  id: 'example',
  from: chatId,
  fromMe: false,
  body: 'Example',
  timestamp: 1800000000,
  hasMedia: false,
}
it('includes personal chats and strips raw metadata, group status, broadcasts and channels', async () => {
  const rows = [chatId, '222@c.us', '333@g.us', 'status@broadcast', '444@newsletter', '../all'].map(
    (id) => ({
      id,
      name: null,
      picture: 'private',
      lastMessage: { ...message, isGroupStatus: id === chatId, _data: 'private' },
    }),
  )
  const inbox = createInbox('test', async () => Response.json(rows))
  const result = await inbox.overview(0)
  expect(result.chats.map((c) => c.id)).toEqual([chatId, '222@c.us'])
  expect(result.chats[0].last).toBeNull()
  expect(result.chats[1].last?.at).toBe(1800000000000)
  expect(result.chats[1].unread).toBeUndefined()
  expect(JSON.stringify(result)).not.toContain('private')
})
it('pages equal timestamps including filtered rows without fetching attachments', async () => {
  const rows = Array.from({ length: 30 }, (_, i) => ({
    ...message,
    id: String(i),
    isGroupStatus: i === 0,
    hasMedia: i === 1,
    media: { mimetype: 'image/jpeg', url: 'private' },
  }))
  const urls: string[] = []
  const inbox = createInbox('test', async (url, init) => {
    expect(init?.method).toBe('GET')
    urls.push(String(url))
    return Response.json(rows)
  })
  const first = await inbox.history({ chatId })
  expect(first.messages).toHaveLength(29)
  expect(first.messages[0].text).toBe('Photo · Example')
  expect(JSON.stringify(first)).not.toContain('private')
  expect(first.next).toBe('1800000000:30')
  const second = await inbox.history({ chatId, before: first.next! })
  expect(second.next).toBe('1800000000:60')
  expect(urls[1]).toContain('filter.timestamp.lte=1800000000&offset=30')
  expect(urls.every((u) => u.includes('downloadMedia=false'))).toBe(true)
  await expect(inbox.history({ chatId: '123@g.us' })).rejects.toThrow()
  expect(urls).toHaveLength(2)
})
it('searches only listed chats, without opening them or returning unrelated content', async () => {
  const urls: string[] = []
  const inbox = createInbox('test', async (url) => {
    urls.push(String(url))
    return Response.json(
      String(url).includes('overview')
        ? [{ id: chatId, name: 'Fiction', lastMessage: message }]
        : [message, { ...message, id: 'other', body: 'Not a match' }],
    )
  })
  const device = {
    status: async () => 'connected' as const,
    start: vi.fn(),
    qr: vi.fn(),
    unlink: vi.fn(),
  }
  const app = request(
    createLinkApp(
      device,
      { setup: async () => false, authenticate: async () => true },
      Date.now,
      inbox,
    ),
  )
  const headers = { Host: 'localhost:3120', Origin: 'http://localhost:3120', 'X-Sift': 'pairing' }
  const login = await app
    .post('/api/link/login')
    .set(headers)
    .send({ passphrase: 'test passphrase only' })
    .expect(200)
  const auth = { ...headers, Cookie: login.headers['set-cookie'][0].split(';')[0] }
  const query = { term: 'EXam', pages: [{ chatId }] }
  const search = () => app.post('/api/link/search').set(auth)
  await search().send(query).expect(403)
  await app.get('/api/link/personal').set(auth).expect(200)
  await search()
    .send({ ...query, pages: Array(4).fill({ chatId }) })
    .expect(400)
  const response = await search().send(query).expect('Cache-Control', 'no-store').expect(200)
  expect(response.body).toEqual([
    { hits: [{ id: message.id, at: message.timestamp * 1000, text: message.body }], next: null },
  ])
  expect(urls).toHaveLength(2)
  expect(urls[1]).toContain('downloadMedia=false')
  expect(urls[1]).not.toContain(query.term)
})
it('protects both reads, rejects non-personal history and rechecks authorization after a slow load', async () => {
  const device = {
    status: vi.fn(async () => 'connected' as const),
    start: vi.fn(),
    qr: vi.fn(),
    unlink: vi.fn(),
  }
  const owner = { setup: async () => false, authenticate: async () => true }
  let now = 1
  const inbox = {
    overview: vi.fn(async () => ({ chats: [], next: null })),
    history: vi.fn(async () => {
      now += 9 * 3600000
      return { messages: [], next: null, earlierUnavailable: true }
    }),
  }
  const app = request(createLinkApp(device, owner, () => now, inbox))
  const headers = { Host: 'localhost:3120', Origin: 'http://localhost:3120', 'X-Sift': 'pairing' }
  await app.get('/api/link/personal').set(headers).expect(401)
  await app.post('/api/link/history').set(headers).send({ chatId }).expect(401)
  const login = await app
    .post('/api/link/login')
    .set(headers)
    .send({ passphrase: 'test passphrase only' })
    .expect(200)
  const auth = { ...headers, Cookie: login.headers['set-cookie'][0].split(';')[0] }
  await app.get('/api/link/personal').set(auth).expect('Cache-Control', 'no-store').expect(200)
  await app.post('/api/link/history').set(auth).send({ chatId: 'status@broadcast' }).expect(400)
  await app.post('/api/link/history').set(auth).send({ chatId }).expect(401)
  expect(inbox.history).toHaveBeenCalledTimes(1)
  expect(inbox.overview).toHaveBeenCalledTimes(1)
})
