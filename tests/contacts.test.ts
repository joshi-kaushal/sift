import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { expect, it, vi } from 'vitest'
import { createContacts, createInbox, createLive } from '@sift/whatsapp-adapter'
import { createLinkApp } from '../apps/api/src/link.js'

const saved = { id: '123@c.us', name: ' Taylor North ', pushname: 'Private', extra: 'private' }
const second = { id: '555@c.us', name: 'Taylor North' }
const lid = '202@lid'
it('pages raw contacts, returns named personal rows only and never treats linked IDs as phone numbers', async () => {
  const rows = [
    saved,
    { ...saved, id: '123@s.whatsapp.net' },
    second,
    { id: lid, name: 'Avery' },
    { id: '1@g.us', name: 'Group' },
    { id: 'status@broadcast', name: 'Status' },
    { id: '2@c.us', pushname: 'Public' },
    { id: '3@c.us', name: ' ' },
    null,
  ]
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json([...rows, ...Array(200 - rows.length).fill({})]))
    .mockResolvedValueOnce(Response.json([]))
  const directory = createContacts('fixture', transport)
  expect(await directory.page(0)).toEqual({
    contacts: [
      { id: saved.id, name: 'Taylor North', phone: '+123' },
      { ...second, phone: '+555' },
      { id: lid, name: 'Avery' },
    ],
    next: 200,
  })
  expect(await directory.page(200)).toEqual({ contacts: [], next: null })
  expect(String(transport.mock.calls[1][0])).toBe(
    'http://sift-gateway:3000/api/contacts/all?session=default&sortBy=id&sortOrder=asc&limit=200&offset=200',
  )
  expect(transport.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true)
})

it('never joins by name, partial phone, mismatched mapping or failed lookup', async () => {
  const lookup = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ lid, pn: '999@c.us' }))
    .mockResolvedValueOnce(new Response('', { status: 404 }))
  const contacts = createContacts('fixture', lookup)
  for (const row of [saved, second])
    expect(await contacts.resolve(row.id, new Set([lid]))).toBe(row.id)
  expect(await contacts.resolve(second.id, new Set([second.id, lid]))).toBe(second.id)
  expect(lookup).toHaveBeenCalledTimes(2)
})

it('binds choices to the login, reuses verified chats and only allows a first send after opening history', async () => {
  const device = {
    status: async () => 'connected' as const,
    start: vi.fn(),
    qr: vi.fn(),
    unlink: vi.fn(),
  }
  const transport = vi.fn<typeof fetch>(async (url) => {
    const path = String(url)
    if (path.includes('/contacts/all?')) return Response.json([saved, second])
    if (path.includes('/overview?')) return Response.json([{ id: lid, name: 'Existing chat' }])
    if (path.includes('/lids/pn/')) return Response.json({ lid, pn: saved.id })
    if (path.includes('/messages?')) return Response.json([])
    throw Error('unexpected request')
  })
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ id: 'FIRST123' }))
    .mockResolvedValueOnce(
      Response.json({ id: 'true_555@c.us_FIRST123', fromMe: true, timestamp: 10, ack: 1 }),
    )
  const app = request(
    createLinkApp(
      device,
      { setup: async () => false, authenticate: async () => true },
      Date.now,
      createInbox('test', transport),
      createLive('test', send),
      createContacts('test', transport),
    ),
  )
  const headers = { Host: 'localhost:3120', Origin: 'http://localhost:3120', 'X-Sift': 'pairing' }
  async function login() {
    const res = await app
      .post('/api/link/login')
      .set(headers)
      .send({ passphrase: 'fictional passphrase' })
      .expect(200)
    return { ...headers, Cookie: res.headers['set-cookie'][0].split(';')[0] }
  }
  const auth = await login()
  const choose = (id: string, session = auth) =>
    app.post('/api/link/contact').set(session).send({ id })
  await app.get('/api/link/contacts').set(headers).expect(401)
  await app.get('/api/link/contacts?offset=-1').set(auth).expect(400)
  await choose(second.id).expect(403)
  await app.get('/api/link/personal').set(auth).expect(200)
  await app.get('/api/link/contacts').set(auth).expect(200).expect('Cache-Control', 'no-store')
  await choose(second.id, await login()).expect(403)
  await choose('7@g.us').expect(400)
  await choose('444@c.us').expect(403)
  await choose(saved.id).expect(200, { id: lid })
  const text = { text: 'First message', chatId: second.id, operationId: randomUUID() }
  const sendText = () => app.post('/api/link/text').set(auth).send(text)
  await sendText().expect(403)
  await choose(second.id).expect(200, { id: second.id })
  await sendText().expect(403)
  await app.post('/api/link/history').set(auth).send({ chatId: second.id }).expect(200)
  expect(send).not.toHaveBeenCalled()
  await sendText().expect(200)
  await sendText().expect(502)
  expect(send).toHaveBeenCalledTimes(2)
  expect(JSON.parse(String(send.mock.calls[1][1]?.body))).toMatchObject({
    chatId: second.id,
    text: text.text,
  })
})
