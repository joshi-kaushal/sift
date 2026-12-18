import { expect, it, vi } from 'vitest'
import { createInbox, personalChange, createLive } from '@sift/whatsapp-adapter'
import { createLinkApp } from '../apps/api/src/link.js'
import { pictureUrl, thumbnail } from '../apps/api/src/pictures.js'
import request from 'supertest'
import { randomUUID } from 'node:crypto'
const id = '123-456@g.us'
const group = {
  id: 'false_123-456@g.us_ORIGINAL_123@lid',
  from: id,
  fromMe: false,
  participant: '123@lid',
  timestamp: 1700000000,
  body: 'Hello',
  _data: { Info: { PushName: 'Taylor' } },
  hasMedia: false,
}
const status = { ...group, id: 'post', body: 'Hidden post', isGroupStatus: true }
it('keeps the owner’s GOWS group rows when reopening history and excludes other groups', async () => {
  const mine = {
    ...group,
    fromMe: true,
    to: '555@c.us',
    participant: '555@c.us',
    id: 'true_' + id + '_OWN_555@c.us',
  }
  const rows = [
    mine,
    { ...mine, from: '222@g.us' },
    { ...mine, id: 'true_222@g.us_OWN_555@c.us' },
    { ...mine, isGroupStatus: true },
    { ...mine, id: 'false_' + id + '_BAD_555@c.us' },
  ]
  const source = createInbox('fixture', async (url) =>
    Response.json(String(url).includes('overview') ? [{ id, lastMessage: mine }] : rows),
  )
  expect((await source.overview(0, 'Groups')).chats[0].last?.id).toBe(mine.id)
  for (let visit = 0; visit < 2; visit++) {
    const { messages } = await source.history({ chatId: id }, true)
    expect(messages.map((m) => m.id)).toEqual([mine.id])
    expect(messages[0]).toMatchObject({ from: 'me', canQuote: true })
  }
  expect((await source.history({ chatId: '555@c.us' })).messages).toEqual([])
  const event = JSON.stringify({ event: 'message.any', session: 'default', payload: mine })
  expect(personalChange(event)).toBe(false)
  expect(personalChange(event, true)).toBe(true)
})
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
it('accepts group metadata events only for the current session and an explicit group stream', () => {
  for (const event of [
    'group.v2.join',
    'group.v2.leave',
    'group.v2.update',
    'group.v2.participants',
  ]) {
    const data = (peer = id, session = 'default') =>
      JSON.stringify({ session, event, payload: { group: { id: peer } } })
    expect(personalChange(data())).toBe(false)
    expect(personalChange(data(), true)).toBe(true)
    expect(personalChange(data('123@lid'), true)).toBe(false)
    expect(personalChange(data(id, 'other'), true)).toBe(false)
  }
})
it('resolves incoming mention addresses and uses an alternate account ID for group access', async () => {
  const live = createLive('fixture', async () =>
    Response.json({
      JID: id,
      IsAnnounce: true,
      Participants: [{ JID: '444@lid', PhoneNumber: '555@s.whatsapp.net', IsSuperAdmin: true }],
    }),
  )
  expect((await live.group(id)).canPost).toBe(false)
  live.bindAccount('123@c.us', '444@lid')
  expect(await live.group(id)).toMatchObject({
    canPost: true,
    members: [{ role: 'Owner', id: '555@c.us', lid: '444@lid', me: true }],
  })
  await expect(live.group('111@g.us')).rejects.toThrow()
  const source = createInbox('fixture', async () =>
    Response.json([
      {
        ...group,
        body: 'Hello @555',
        _data: {
          Message: {
            extendedTextMessage: { contextInfo: { mentionedJID: ['555@s.whatsapp.net'] } },
          },
        },
      },
    ]),
  )
  expect((await source.history({ chatId: id }, true)).messages[0]).toMatchObject({
    mentions: ['555@c.us'],
    memberId: '123@lid',
  })
})

it('requires a verified mapping before accepting a linked-ID-only membership', async () => {
  const live = createLive('fixture', async (url) =>
    Response.json(
      String(url).includes('/lids/pn/')
        ? { pn: '123@c.us', lid: '444@lid' }
        : { JID: id, IsAnnounce: false, Participants: [{ JID: '444@lid' }] },
    ),
  )
  live.bindAccount('999@c.us')
  expect((await live.group(id)).canPost).toBe(false)
  live.bindAccount('123@c.us')
  expect((await live.group(id)).canPost).toBe(true)
})

it('requires a listed and opened group and restricts quoted sends to its own messages', async () => {
  const device = {
    status: vi.fn(async () => 'connected' as const),
    start: vi.fn(),
    qr: vi.fn(),
    unlink: vi.fn(),
  }
  const owner = { setup: async () => false, authenticate: async () => true }
  const sentId = 'true_123-456@g.us_EXAMPLE123_555@c.us'
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ id: 'EXAMPLE123' }))
    .mockResolvedValueOnce(Response.json({ id: sentId }))
  const details = {
    JID: id,
    Name: 'Book club',
    Topic: 'Books',
    IsAnnounce: false,
    Participants: [
      { JID: '555@s.whatsapp.net', IsAdmin: false },
      { JID: '123@lid', DisplayName: 'Taylor' },
    ],
  }
  const live = createLive('fake', async (url, init) =>
    String(url).includes('/groups/') ? Response.json(details) : transport(url, init),
  )
  live.bindAccount('555@c.us')
  const app = request(createLinkApp(device, owner, Date.now, inbox(), live))
  const headers = { Host: 'localhost:3120', Origin: 'http://localhost:3120', 'X-Sift': 'pairing' }
  await app.post('/api/link/picture').set(headers).send({ chatId: id }).expect(401)
  const login = await app
    .post('/api/link/login')
    .set(headers)
    .send({ passphrase: 'a fictional passphrase' })
    .expect(200)
  const auth = { ...headers, Cookie: login.headers['set-cookie'][0].split(';')[0] }
  const open = () => app.post('/api/link/history').set(auth).send({ chatId: id })
  const input = {
    chatId: id,
    text: 'See you Saturday @123',
    mentions: ['123@lid'],
    operationId: randomUUID(),
    replyTo: group.id,
  }
  const send = (value: object) => app.post('/api/link/text').set(auth).send(value)
  await send(input).expect(403)
  await app.get('/api/link/personal').set(auth).expect(200)
  await open().expect(403)
  await app.get('/api/link/personal?scope=Groups').set(auth).expect(200)
  await send(input).expect(403)
  const info = () => app.post('/api/link/group').set(auth).send({ chatId: id })
  await info().expect(403)
  const page = await open().expect(200)
  expect((await info().expect(200)).body).toMatchObject({
    id,
    description: 'Books',
    canPost: true,
    members: [
      { id: '555@c.us', me: true },
      { id: '123@lid', name: 'Taylor', me: false },
    ],
  })
  const second = await app
    .post('/api/link/login')
    .set(headers)
    .send({ passphrase: 'a fictional passphrase' })
    .expect(200)
  const other = { ...headers, Cookie: second.headers['set-cookie'][0].split(';')[0] }
  await app.post('/api/link/text').set(other).send(input).expect(403)
  await app
    .post('/api/link/text')
    .set(other)
    .send({ ...input, replyTo: undefined })
    .expect(403)
  expect(page.body.messages).toHaveLength(1)
  expect(page.body.messages[0].sender).toBe('Taylor')
  expect(page.body.messages[0].canQuote).toBe(true)
  expect(page.body.messages[0].canReact).toBe(true)
  const view = { chatId: id, latest: group.id, ids: [group.id], receipts: false }
  expect(page.body.messages[0].receiptEligible).toBe(true)
  const reads = { personal: true, group: true }
  const path = '/api/link/reads'
  const change = { kind: 'group', enabled: false }
  await app.post(path).set(headers).send(change).expect(401)
  await app
    .post(path)
    .set(auth)
    .send({ ...change, enabled: 'false' })
    .expect(400)
  expect((await app.get('/api/link/session').set(auth)).body.reads).toEqual(reads)
  await app.post(path).set(auth).send(change).expect(200, { personal: true, group: false })
  expect((await app.get('/api/link/session').set(other)).body.reads.group).toBe(false)
  await app.post('/api/link/viewed').set(auth).send(view).expect(200)
  await app
    .post('/api/link/viewed')
    .set(auth)
    .send({ ...view, receipts: true })
    .expect(200)
  expect(transport).not.toHaveBeenCalled()
  await app
    .post(path)
    .set(auth)
    .send({ ...change, enabled: true })
    .expect(200, reads)
  await send({ ...input, chatId: 'status@broadcast' }).expect(400)
  await send({ ...input, mentions: ['all'] }).expect(400)
  await send({ ...input, text: '@911', mentions: ['911@lid'] }).expect(409)
  details.IsAnnounce = true
  await send(input).expect(409)
  details.Participants[0].IsAdmin = true
  await send({ ...input, replyTo: status.id }).expect(403)
  await send({ ...input, replyTo: 'false_999@lid_ORIGINAL' }).expect(403)
  await send({ ...input, chatId: '777@g.us' }).expect(403)
  await app.post('/api/link/history').set(auth).send({ chatId: '777@g.us' }).expect(200)
  await send({ ...input, chatId: '777@g.us' }).expect(403)
  await app
    .post('/api/link/picture')
    .set(auth)
    .send({ chatId: id, url: 'https://example.org' })
    .expect(404)
  expect(transport).not.toHaveBeenCalled()
  const result = await send(input).expect(200)
  expect(result.body).toMatchObject({
    chatId: id,
    from: 'me',
    type: 'text',
    id: sentId,
    canQuote: true,
    delivery: 'sent',
    operationId: input.operationId,
  })
  expect(result.body.canReact).toBe(true)
  await send(input).expect(502)
  expect(transport).toHaveBeenCalledTimes(2)
  expect(String(transport.mock.calls[1][0])).toMatch(/\/sendText$/)
  expect(JSON.parse(String(transport.mock.calls[1][1]?.body))).toEqual({
    session: 'default',
    id: 'EXAMPLE123',
    chatId: id,
    text: input.text,
    mentions: input.mentions,
    reply_to: group.id,
    linkPreview: false,
    linkPreviewHighQuality: false,
  })
})

it('never retries a timed-out group text or substitutes a matching token from a different group', async () => {
  const input = { chatId: id, text: 'Plain group text', operationId: randomUUID() }
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ id: 'GROUPMSG1' }))
    .mockRejectedValueOnce(new Error('timeout'))
  const live = createLive('fixture', transport)
  await expect(live.send(input, () => true)).rejects.toThrow()
  expect(await live.send(input, () => true)).toBeNull()
  const rows = [id, '777@g.us'].map((chatId) => ({
    chatId,
    id: 'true_' + chatId + '_GROUPMSG1_123@lid',
    type: 'text' as const,
    from: 'me' as const,
    text: input.text,
    at: 1000,
  }))
  live.correlate(rows)
  expect(rows[0]).toMatchObject({ operationId: input.operationId, canQuote: true })
  expect(rows[1]).not.toHaveProperty('operationId')
  expect(transport).toHaveBeenCalledTimes(2)
})

it('accepts only the exact group and reserved token, then reconciles an uncertain send by its group echo', async () => {
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ id: 'TESTGROUP' }))
    .mockResolvedValueOnce(Response.json({ id: 'true_555@g.us_TESTGROUP_999@lid' }))
  const live = createLive('fixture', transport)
  const input = { chatId: id, text: 'Hello', operationId: randomUUID() }
  expect(await live.send(input, () => true)).toBeNull()
  expect(await live.send(input, () => true)).toBeNull()
  const echo = {
    ...group,
    id: 'true_' + id + '_TESTGROUP_777@lid',
    fromMe: true,
    to: '777@lid',
    participant: '777@lid',
    ack: 3,
    replyTo: { id: 'ORIGINAL', body: group.body, hasMedia: false, participant: group.participant },
  }
  const rows = [
    group,
    echo,
    { ...echo, id: 'true_555@g.us_TESTGROUP_777@lid' },
    { ...echo, id: 'true_' + id + '_ANOTHER_777@lid' },
  ]
  const { messages } = await createInbox('fixture', async () => Response.json(rows)).history(
    { chatId: id },
    true,
  )
  live.correlate(messages)
  expect(messages.filter((m) => m.operationId)).toEqual([
    expect.objectContaining({
      id: echo.id,
      operationId: input.operationId,
      canQuote: true,
      delivery: 'sent',
      quote: { text: 'Hello', from: 'them', sender: 'Taylor' },
    }),
  ])
  expect(messages.find((m) => m.id.includes('555@g.us'))?.canQuote).toBeUndefined()
  expect(transport).toHaveBeenCalledTimes(2)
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
