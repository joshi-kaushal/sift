import { randomUUID } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import request from 'supertest'
import { createInbox, createLive } from '@sift/whatsapp-adapter'
import { createLinkApp } from '../apps/api/src/link.js'

const chatId = '101@lid'
const incoming = {
  id: 'false_222@c.us_ORIGINAL',
  from: '222@c.us',
  fromMe: false,
  timestamp: 100,
  body: 'The first text',
  hasMedia: false,
}
const outgoing = {
  ...incoming,
  id: 'true_222@c.us_RESPONSE',
  timestamp: 101,
  fromMe: true,
  to: '222@c.us',
  body: 'The reply',
}
const replyTo = {
  id: 'ORIGINAL',
  body: incoming.body,
  hasMedia: false,
  participant: incoming.from,
  _data: { secret: 'private' },
}

it('shows the quoted excerpt and only attributes a unique same-page original', async () => {
  const rows: unknown[] = [{ ...outgoing, replyTo }, incoming]
  const inbox = createInbox('fixture', async () => Response.json(rows))
  const history = async () => (await inbox.history({ chatId })).messages.at(-1)
  expect(await history()).toMatchObject({ quote: { text: incoming.body, from: 'them' } })
  rows.pop()
  expect(await history()).toMatchObject({ quote: { text: incoming.body } })
  expect(JSON.stringify(await history())).not.toMatch(/private|participant|secret/)
  rows[0] = { ...outgoing, replyTo: { ...replyTo, hasMedia: true } }
  expect(await history()).toMatchObject({ quote: { text: 'Attachment' } })
  rows.push({
    ...incoming,
    fromMe: true,
    id: 'true_222@c.us_ORIGINAL',
    hasMedia: true,
    media: { mimetype: 'image/jpeg' },
    body: '',
  })
  expect(await history()).toMatchObject({ quote: { text: 'Photo', from: 'me' } })
  rows[0] = {
    ...outgoing,
    replyTo,
    _data: { Message: { extendedTextMessage: { contextInfo: { remoteJID: 'status@broadcast' } } } },
  }
  expect(await history()).not.toMatchObject({ quote: { text: incoming.body } })
  expect(await history()).toMatchObject({ quote: { kind: 'status', text: 'Reply to status' } })
})

it('labels view-once messages and their replies without exposing the original', async () => {
  const media = {
    ...incoming,
    hasMedia: true,
    body: 'Private caption',
    _data: { IsViewOnce: true },
  }
  const reply = {
    ...outgoing,
    replyTo: { ...replyTo, hasMedia: true, body: 'Private caption' },
    _data: {
      Message: {
        extendedTextMessage: { contextInfo: { quotedMessage: { viewOnceMessageV2: {} } } },
      },
    },
  }
  const rows: unknown[] = [reply, media]
  const inbox = createInbox('fixture', async () => Response.json(rows))
  const result = await inbox.history({ chatId }, false, (_id, loader) =>
    expect(loader).toBeUndefined(),
  )
  const live = createLive('fixture')
  live.correlate(result.messages)
  expect(JSON.stringify(result)).not.toContain('Private caption')
  expect(result.messages[0]).toMatchObject({ viewOnce: true, text: 'View once message' })
  expect(result.messages[0].canReact).toBeUndefined()
  expect(result.messages[1]).toMatchObject({
    quote: { kind: 'viewOnce', text: 'Reply to view once message' },
  })
  rows.pop()
  expect((await inbox.history({ chatId })).messages[0].quote?.text).toBe(
    'Reply to view once message',
  )
  rows[0] = { ...outgoing, replyTo }
  rows.push({ ...media, _data: { Message: { imageMessage: { viewOnce: true } } } })
  const samePage = (await inbox.history({ chatId })).messages
  expect(samePage[1].quote?.kind).toBe('viewOnce')
  expect(JSON.stringify(samePage)).not.toContain(incoming.body)
  const overview = await createInbox('fixture', async () =>
    Response.json([{ id: chatId, lastMessage: rows[1] }]),
  ).overview(0)
  expect(overview.chats[0].last).toMatchObject({ viewOnce: true, text: 'View once message' })
  expect(JSON.stringify(overview)).not.toContain('Private caption')
})

it('quotes received media and confirmed sends only within the original session and chat', async () => {
  const device = {
    status: async () => 'connected' as const,
    start: vi.fn(),
    qr: vi.fn(),
    unlink: vi.fn(),
  }
  const media = { ...incoming, id: 'false_222@c.us_IMAGE', hasMedia: true }
  const other = '333@lid'
  const inbox = createInbox('fixture', async (url) => {
    if (String(url).includes('/overview')) return Response.json([{ id: chatId }, { id: other }])
    return Response.json(String(url).includes('333%40lid') ? [] : [incoming, media])
  })
  const gateway = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ id: 'OPERATION' }))
    .mockResolvedValueOnce(Response.json(outgoing))
  const app = request(
    createLinkApp(
      device,
      { setup: async () => false, authenticate: async () => true },
      Date.now,
      inbox,
      createLive('fixture', gateway),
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
  const auth = await login()
  const text = { chatId, text: 'The reply', replyTo: incoming.id, operationId: randomUUID() }
  const send = (value: object) => app.post('/api/link/text').set(auth).send(value)
  await app.get('/api/link/personal').set(auth).expect(200)
  await send(text).expect(403)
  for (const id of [chatId, other])
    await app.post('/api/link/history').set(auth).send({ chatId: id }).expect(200)
  await send({ ...text, chatId: other }).expect(403)
  await send({ ...text, chatId: other, replyTo: media.id }).expect(403)
  await send({ ...text, replyTo: 'false_222@c.us_UNKNOWN' }).expect(403)
  await send({ ...text, replyTo: '' }).expect(400)
  await app
    .post('/api/link/text')
    .set(await login())
    .send(text)
    .expect(403)
  expect(gateway).not.toHaveBeenCalled()
  await send(text).expect(200)
  await send(text).expect(502)
  expect(gateway).toHaveBeenCalledTimes(2)
  for (const replyTo of [outgoing.id, media.id]) {
    gateway
      .mockResolvedValueOnce(Response.json({ id: 'OPERATION2' }))
      .mockResolvedValueOnce(Response.json(outgoing))
    await send({ ...text, replyTo, operationId: randomUUID() }).expect(200)
    expect(JSON.parse(String(gateway.mock.calls.at(-1)?.[1]?.body)).reply_to).toBe(replyTo)
  }
  const [url, init] = gateway.mock.calls[1]
  expect(String(url)).toMatch(/\/sendText$/)
  expect(JSON.parse(String(init?.body))).toEqual({
    session: 'default',
    chatId,
    text: text.text,
    id: 'OPERATION',
    reply_to: incoming.id,
    linkPreview: false,
    linkPreviewHighQuality: false,
  })
})

it('links a quote to the original on another history page without copying gateway fields', async () => {
  const rows: unknown[] = [{ ...outgoing, replyTo }]
  const inbox = createInbox('fixture', async () => Response.json(rows))
  const [reply] = (await inbox.history({ chatId })).messages
  rows[0] = incoming
  const [source] = (await inbox.history({ chatId })).messages
  expect(source.originKeys).toContain(reply.replyKey)
  expect(JSON.stringify(reply)).not.toMatch(/private|participant|ORIGINAL/)
})
