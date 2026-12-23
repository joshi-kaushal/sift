import { it, expect, vi } from 'vitest'
import request from 'supertest'
import { createInbox, createLive, personalChange } from '@sift/whatsapp-adapter'
import { createLinkApp } from '../apps/api/src/link.js'
import { activity, deliveryOf } from '../packages/whatsapp-adapter/src/activity.js'
import type { Chat, Message } from '@sift/shared'

const chatId = '1000@lid'
const peer = '123@c.us'
const incoming = {
  id: 'false_' + peer + '_A',
  fromMe: false,
  from: peer,
  ack: 2,
  body: 'Example',
  timestamp: 1800000000,
  hasMedia: false,
}
const outgoing = { ...incoming, fromMe: true, id: 'true_' + peer + '_A', to: peer }
const other = { ...incoming, id: 'false_' + peer + '_B', timestamp: 1800000001 }
function page(rows: unknown[]) {
  return createInbox('fixture', async () => Response.json(rows)).history({ chatId })
}
it('maps consistent personal acknowledgements only and resists stale snapshots', async () => {
  const state = activity()
  const { messages } = await page([incoming, outgoing])
  const sent = messages.find((m) => m.from === 'me')!
  expect(sent.delivery).toBe('delivered')
  expect(messages.find((m) => m.from === 'them')?.delivery).toBeUndefined()
  expect(deliveryOf({ ack: 2, ackName: 'READ' })).toBeUndefined()
  expect(deliveryOf({ ack: 0, ackName: 'PENDING' })).toBe('pending')
  expect(deliveryOf({ ack: 42 })).toBeUndefined()
  expect(deliveryOf({ ackName: 'SERVER' })).toBe('sent')
  expect(deliveryOf({ ack: -1 })).toBe('failed')
  expect(deliveryOf({ ack: 4 })).toBe('played')
  const event = JSON.stringify({
    event: 'message.ack',
    session: 'default',
    payload: { ...outgoing, ack: 3, ackName: 'READ' },
  })
  expect(personalChange(event, false, state.observe)).toBe(true)
  state.decorate(sent)
  expect(sent.delivery).toBe('read')
  state.observe('message.ack', { ...outgoing, ack: 1 })
  const stale = { ...sent, delivery: 'delivered' as const }
  state.decorate(stale)
  expect(stale.delivery).toBe('read')
})
it('counts new incoming events once across merged aliases, never infers WhatsApp unread counts', async () => {
  const state = activity()
  const { messages } = await page([incoming, other])
  const chat: Chat = {
    id: chatId,
    kind: 'personal',
    name: 'Taylor',
    avatar: null,
    last: messages[1],
  }
  state.overview(chat)
  expect(chat.newInSift).toBeUndefined()
  for (const payload of [
    incoming,
    incoming,
    other,
    outgoing,
    { ...incoming, id: 'false_123@c.us_C', isGroupStatus: true },
  ])
    state.observe('message.any', payload)
  state.overview(chat)
  expect(chat.newInSift).toBe(2)
  expect(state.unreadChats()).toEqual({ personal: 1, group: 0 })
  expect(chat.unread).toBeUndefined()
  expect(state.viewed([messages[0]], false)).toEqual([])
  state.observe('message.any', incoming)
  expect(state.count(chatId)).toBe(1)
  state.reset()
  expect(state.count(chatId)).toBe(0)
})
it('counts distinct chats and targets visible group texts by their full keys only once', async () => {
  const state = activity()
  const group = '123-456@g.us'
  const first = { ...incoming, from: group, id: 'false_' + group + '_ONE_123@lid' }
  const second = { ...first, id: 'false_' + group + '_TWO_321@c.us' }
  for (const payload of [
    incoming,
    other,
    first,
    first,
    second,
    { ...first, from: '987@g.us' },
    { ...first, id: 'false_789@g.us_THREE_321@lid', from: '789@g.us', isGroupStatus: true },
  ])
    state.observe('message.any', payload)
  expect(state.unreadChats()).toEqual({ personal: 1, group: 1 })
  const { messages } = await createInbox('fixture', async () =>
    Response.json([first, second]),
  ).history({ chatId: group }, true)
  messages.forEach(state.decorate)
  expect(messages.every((m) => m.newInSift)).toBe(true)
  const transport = vi.fn<typeof fetch>().mockResolvedValue(Response.json({}))
  const live = createLive('fixture', transport)
  const input = {
    chatId: group,
    latest: messages.at(-1)!.id,
    ids: messages.map((m) => m.id),
    receipts: false,
  }
  expect(await live.viewed(input, messages)).toMatchObject({ remaining: 0 })
  live.preferences.setRead({ kind: 'group', enabled: false })
  const enabled = { ...input, receipts: true }
  await live.viewed(enabled, messages)
  expect(transport).not.toHaveBeenCalled()
  live.preferences.setRead({ kind: 'group', enabled: true })
  live.preferences.setRead({ kind: 'personal', enabled: false })
  await live.viewed({ ...enabled, latest: 'stale' }, messages)
  expect(transport).not.toHaveBeenCalled()
  await live.viewed(enabled, messages)
  await live.viewed(enabled, messages)
  expect(transport).toHaveBeenCalledTimes(1)
  const [url, init] = transport.mock.calls[0]
  expect(String(url)).toMatch(/\/api\/sendSeen$/)
  expect(JSON.parse(String(init?.body))).toEqual({
    session: 'default',
    type: 'read',
    chatId: group,
    messageIds: input.ids,
  })
  state.viewed(messages.slice(0, 1), false)
  expect(state.unreadChats().group).toBe(1)
  state.viewed(messages, false)
  expect(state.unreadChats()).toEqual({ personal: 1, group: 0 })
})
it('excludes group media, sender conflicts, incomplete and unrelated group keys', async () => {
  const group = '123@g.us'
  const row = { ...incoming, from: group, participant: '321@lid' }
  const rows = [
    { ...row, id: 'false_123@g.us_A_321@lid', hasMedia: true },
    { ...row, id: 'false_123@g.us_B_333@lid' },
    { ...row, id: 'false_123@g.us_C' },
    { ...row, id: 'false_456@g.us_D_321@lid' },
    { ...row, id: 'true_123@g.us_E_321@lid' },
    { ...row, id: 'false_123@g.us_F_321@lid', body: '' },
  ]
  const { messages } = await createInbox('fixture', async () => Response.json(rows)).history(
    { chatId: group },
    true,
  )
  expect(messages.some((m) => m.receiptEligible)).toBe(false)
  const transport = vi.fn()
  await createLive('fixture', transport).viewed(
    {
      chatId: group,
      latest: messages.at(-1)!.id,
      ids: messages.map((m) => m.id),
      receipts: true,
    },
    messages,
  )
  expect(transport).not.toHaveBeenCalled()
})
it('refuses stale views, unlisted threads and invalid targets, never sends a broad read', async () => {
  let rows = [incoming, other]
  const history = vi.fn(async () => page(rows))
  const inbox = {
    history,
    overview: async () => ({
      chats: [{ id: chatId, kind: 'personal' as const, name: 'Taylor', avatar: null, last: null }],
      next: null,
    }),
  }
  const device = {
    status: async () => 'connected' as const,
    start: vi.fn(),
    qr: vi.fn(),
    unlink: vi.fn(),
  }
  const transport = vi.fn<typeof fetch>().mockResolvedValue(Response.json({}))
  const app = request(
    createLinkApp(
      device,
      { setup: async () => false, authenticate: async () => true },
      Date.now,
      inbox,
      createLive('fake', transport),
    ),
  )
  const headers = { Host: 'localhost:3120', Origin: 'http://localhost:3120', 'X-Sift': 'pairing' }
  const input = { chatId, latest: other.id, ids: [other.id], receipts: true }
  await app.post('/api/link/viewed').set(headers).send(input).expect(401)
  const login = await app
    .post('/api/link/login')
    .set(headers)
    .send({ passphrase: 'fictional testing only' })
    .expect(200)
  const auth = { ...headers, Cookie: login.headers['set-cookie'][0].split(';')[0] }
  const mark = (body: object) => app.post('/api/link/viewed').set(auth).send(body)
  await mark(input).expect(403)
  await app.get('/api/link/personal').set(auth).expect(200)
  await app.post('/api/link/history').set(auth).send({ chatId }).expect(200)
  await mark({ ...input, chatId: '123@g.us' }).expect(403)
  await mark({ ...input, ids: [other.id, other.id] }).expect(400)
  await mark({ ...input, ids: [] }).expect(400)
  await mark({ ...input, ids: [], through: 1 }).expect(400)
  await mark({ ...input, ids: ['other-chat'] }).expect(409)
  await mark({ ...input, receipts: false }).expect(200)
  rows = [...rows, { ...other, id: 'false_123@c.us_NEW', timestamp: other.timestamp + 1 }]
  await mark(input).expect(409)
  expect(transport).not.toHaveBeenCalled()
  rows = [incoming, other]
  const select = (enabled: boolean) =>
    app.post('/api/link/reads').set(auth).send({ kind: 'personal', enabled })
  await select(false).expect(200)
  await mark(input).expect(200)
  expect(transport).not.toHaveBeenCalled()
  await select(true).expect(200)
  await mark(input).expect(200)
  await mark(input).expect(200)
  expect(transport).toHaveBeenCalledTimes(1)
  const [url, init] = transport.mock.calls[0]
  expect(String(url)).toMatch(/\/api\/sendSeen$/)
  expect(JSON.parse(String(init?.body))).toEqual({
    session: 'default',
    type: 'read',
    chatId,
    messageIds: [other.id],
  })
})
it('excludes media, malformed IDs, mismatched senders, unsupported content and outgoing messages', async () => {
  const { messages } = await page([
    { ...incoming, hasMedia: true },
    { ...other, from: '888@lid' },
    outgoing,
    { ...incoming, id: 'malformed' },
    { ...incoming, id: 'false_123@c.us_C', body: '' },
  ])
  expect(messages.some((m) => m.receiptEligible)).toBe(false)
  const transport = vi.fn()
  const live = createLive('test', transport)
  const send = (selected: Message[]) =>
    live.viewed(
      { chatId, latest: messages.at(-1)!.id, receipts: true, ids: selected.map((m) => m.id) },
      messages,
    )
  expect(await send(messages)).toBeNull()
  await send(messages.filter((m) => m.from === 'them'))
  expect(transport).not.toHaveBeenCalled()
})
