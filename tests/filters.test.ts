import { expect, it, vi } from 'vitest'
import { createInbox, personalChange, createLive } from '@sift/whatsapp-adapter'
import { createLinkApp } from '../apps/api/src/link.js'
import { pictureUrl, thumbnail } from '../apps/api/src/pictures.js'
import request from 'supertest'
import { randomUUID } from 'node:crypto'
const id = '123-456@g.us'
const group = {
  id: 'msg',
  from: id,
  fromMe: false,
  participant: '123@lid',
  timestamp: 1700000000,
  body: 'Hello',
  _data: { Info: { PushName: 'Taylor' } },
  hasMedia: false,
}
const status = { ...group, id: 'post', body: 'Hidden post', isGroupStatus: true }
const chats = [
  { id, name: 'Book club', lastMessage: group },
  {
    id: '999@lid',
    name: null,
    lastMessage: { ...group, from: '999@lid' },
    picture: 'https://pps.whatsapp.net/example.jpg',
  },
  { id: '777@g.us', name: 'Quiet', lastMessage: status },
  { id: 'status@broadcast' },
  { id: '11@newsletter' },
]
function inbox() {
  return createInbox('fictional', async (url) =>
    Response.json(String(url).includes('overview') ? chats : [group, status]),
  )
}
it('separates groups, drops Status previews, and derives display names from eligible incoming messages', async () => {
  const source = inbox()
  const personal = await source.overview(0)
  expect(personal.chats.map((c) => c.name)).toEqual(['Taylor'])
  const all = await source.overview(0, 'All')
  expect(all.chats).toHaveLength(3)
  expect(JSON.stringify(all)).not.toMatch(/Hidden post|pps.whatsapp|_data/)
  const groups = await source.overview(0, 'Groups')
  expect(groups.chats.map((c) => c.name)).toEqual(['Book club', 'Quiet'])
  expect(groups.chats[0].last?.sender).toBe('Taylor')
  expect(groups.chats[1].last).toBeNull()
  const event = JSON.stringify({ session: 'default', event: 'message.any', payload: group })
  expect(personalChange(event)).toBe(false)
  expect(personalChange(event, true)).toBe(true)
})
it('requires a listed group before browsing, filters group Status and never authorizes group sends', async () => {
  const device = {
    status: vi.fn(async () => 'connected' as const),
    start: vi.fn(),
    qr: vi.fn(),
    unlink: vi.fn(),
  }
  const owner = { setup: async () => false, authenticate: async () => true }
  const transport = vi.fn()
  const app = request(
    createLinkApp(device, owner, Date.now, inbox(), createLive('fake', transport)),
  )
  const headers = { Host: 'localhost:3120', Origin: 'http://localhost:3120', 'X-Sift': 'pairing' }
  await app.post('/api/link/picture').set(headers).send({ chatId: id }).expect(401)
  const login = await app
    .post('/api/link/login')
    .set(headers)
    .send({ passphrase: 'a fictional passphrase' })
    .expect(200)
  const auth = { ...headers, Cookie: login.headers['set-cookie'][0].split(';')[0] }
  const open = () => app.post('/api/link/history').set(auth).send({ chatId: id })
  await app.get('/api/link/personal').set(auth).expect(200)
  await open().expect(403)
  await app.get('/api/link/personal?scope=Groups').set(auth).expect(200)
  const page = await open().expect(200)
  expect(page.body.messages).toHaveLength(1)
  expect(page.body.messages[0].sender).toBe('Taylor')
  const view = { chatId: id, latest: group.id, ids: [group.id], receipts: false }
  await app.post('/api/link/viewed').set(auth).send(view).expect(200)
  await app
    .post('/api/link/viewed')
    .set(auth)
    .send({ ...view, receipts: true })
    .expect(400)
  await app
    .post('/api/link/text')
    .set(auth)
    .send({ chatId: id, text: 'never', operationId: randomUUID() })
    .expect(400)
  await app
    .post('/api/link/picture')
    .set(auth)
    .send({ chatId: id, url: 'https://example.org' })
    .expect(404)
  expect(transport).not.toHaveBeenCalled()
})
it('only proxies bounded profile images from the fixed WhatsApp host with no redirects or credentials', async () => {
  for (const invalid of [
    'http://pps.whatsapp.net/abc',
    'https://pps.whatsapp.net.example.org/',
    'https://x@pps.whatsapp.net/',
    'https://localhost/',
  ])
    expect(pictureUrl(invalid)).toBeUndefined()
  const url = 'https://pps.whatsapp.net/example.jpg'
  const jpeg = new Uint8Array([255, 216, 255, ...Array(12).fill(0)])
  const transport = vi.fn(
    async () => new Response(jpeg, { headers: { 'Content-Type': 'image/jpeg' } }),
  )
  const result = await thumbnail(url, transport)
  expect(result?.type).toBe('image/jpeg')
  expect(transport).toHaveBeenCalledWith(
    url,
    expect.objectContaining({ redirect: 'error', credentials: 'omit' }),
  )
  for (const bytes of [new Uint8Array(100), new Uint8Array(1024 * 1024 + 1)]) {
    expect(
      await thumbnail(
        url,
        async () => new Response(bytes, { headers: { 'Content-Type': 'image/jpeg' } }),
      ),
    ).toBeUndefined()
  }
})
