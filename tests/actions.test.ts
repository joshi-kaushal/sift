import { randomUUID } from 'node:crypto'
import { it, expect, vi } from 'vitest'
import request from 'supertest'
import { createInbox, createLive } from '@sift/whatsapp-adapter'
import { messageOptions, type Message } from '@sift/shared'
import { createLinkApp } from '../apps/api/src/link.js'
import { messageChanges } from '../packages/whatsapp-adapter/src/actions.js'

const chatId = '101@lid'
const destination = '222@g.us'
const mine = {
  id: 'true_101@lid_FIRST',
  fromMe: true,
  to: chatId,
  body: 'Old text',
  timestamp: Math.floor(Date.now() / 1000),
  hasMedia: false,
}
const other = {
  ...mine,
  id: 'false_101@lid_SECOND',
  fromMe: false,
  from: chatId,
  timestamp: mine.timestamp + 1,
}
const edit = () => ({
  chatId,
  messageId: mine.id,
  expected: mine.body,
  action: 'edit' as const,
  text: 'New text',
  operationId: randomUUID(),
})
const forward = () => ({
  chatId,
  messageId: other.id,
  expected: other.body,
  action: 'forward' as const,
  destination,
  operationId: randomUUID(),
})
const remove = () => ({
  chatId,
  messageId: mine.id,
  expected: mine.body,
  action: 'delete' as const,
  operationId: randomUUID(),
})
const headers = { Host: 'localhost:3120', Origin: 'http://localhost:3120', 'X-Sift': 'pairing' }

async function fixture() {
  const writes: { url: string; method?: string; body?: unknown }[] = []
  const controls = { restricted: false, wrongId: false, timeout: false }
  const transport: typeof fetch = async (url, init) => {
    const path = decodeURIComponent(new URL(String(url)).pathname)
    if (init?.method !== 'GET') {
      writes.push({
        url: path,
        method: init?.method,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      })
      if (controls.timeout) throw Error('lost response')
      return Response.json({
        id: path.endsWith('/forwardMessage')
          ? 'true_222@g.us_RESERVED1_555@lid'
          : 'true_101@lid_UPDATE',
      })
    }
    if (path.endsWith('/overview'))
      return Response.json([
        { id: chatId, name: 'Alex', lastMessage: mine },
        { id: destination, name: 'Book club' },
      ])
    if (path.endsWith('/messages')) return Response.json(path.includes(chatId) ? [other, mine] : [])
    if (path.endsWith('new-message-id')) return Response.json({ id: 'RESERVED1' })
    if (path.endsWith('/groups/' + destination))
      return Response.json({
        JID: destination,
        Participants: [{ JID: '555@lid' }],
        IsAnnounce: controls.restricted,
      })
    if (path.endsWith('/' + mine.id))
      return Response.json(controls.wrongId ? { ...mine, id: 'true_999@lid_FIRST' } : mine)
    if (path.endsWith('/' + other.id)) return Response.json(other)
    throw Error('unexpected request')
  }
  const live = createLive('fictional', transport)
  live.bindAccount('555@lid')
  const device = {
    status: vi.fn(async () => 'connected' as const),
    start: vi.fn(),
    qr: vi.fn(),
    unlink: vi.fn(),
  }
  const owner = { setup: async () => false, authenticate: async () => true }
  const app = request(
    createLinkApp(device, owner, Date.now, createInbox('fixture', transport), live),
  )
  const login = await app
    .post('/api/link/login')
    .set(headers)
    .send({ passphrase: 'fictional test passphrase' })
    .expect(200)
  const auth = { ...headers, Cookie: login.headers['set-cookie'][0].split(';')[0] }
  const send = (input: object) => app.post('/api/link/action').set(auth).send(input)
  const list = () => app.get('/api/link/personal?scope=All').set(auth).expect(200)
  const open = () => app.post('/api/link/history').set(auth).send({ chatId }).expect(200)
  return { app, auth, send, writes, controls, list, open }
}

it('restricts actions to exact authorized sources, original authors, current text and listed destinations', async () => {
  const { app, send, list, open, writes, controls } = await fixture()
  await app.post('/api/link/action').set(headers).send(edit()).expect(401)
  await list()
  await send(edit()).expect(403)
  await open()
  await send({ ...edit(), text: '  ' }).expect(400)
  await send({ ...edit(), messageId: other.id }).expect(403)
  await send({ ...remove(), messageId: other.id }).expect(403)
  await send({ ...edit(), expected: 'different' }).expect(409)
  await send({ ...forward(), destination: '888@lid' }).expect(403)
  await send({ ...forward(), destination: chatId }).expect(403)
  await send({ ...forward(), destination: 'status@broadcast' }).expect(400)
  controls.restricted = true
  await send(forward()).expect(409)
  controls.wrongId = true
  await send(remove()).expect(409)
  expect(writes).toEqual([])
})

it('closes the edit window 15 minutes after sending even if the chat is already open', async () => {
  const { send, writes, list, open } = await fixture()
  await list()
  await open()
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime((mine.timestamp + 15 * 60) * 1000)
    await send(edit()).expect(409)
    expect(writes).toEqual([])
    await send(remove()).expect(200)
  } finally {
    vi.useRealTimers()
  }
})

it('edits once without previews, projects changes over stale history and revokes only the selected message', async () => {
  const { send, writes, list, open, app, auth } = await fixture()
  await list()
  await open()
  const input = edit()
  await send(input).expect(200)
  await send(input).expect(409)
  expect((await open()).body.messages[0]).toMatchObject({
    text: 'New text',
    edited: true,
    canReact: true,
  })
  expect((await list()).body.chats[0].last.text).toBe('New text')
  await send({ ...remove(), expected: 'New text' }).expect(200)
  const deleted = (await open()).body.messages[0]
  expect(deleted).toMatchObject({ deleted: true, text: 'Message deleted' })
  expect(deleted.canReact).toBeUndefined()
  await app
    .post('/api/link/reaction')
    .set(auth)
    .send({ chatId, messageId: mine.id, reaction: '👍', operationId: randomUUID() })
    .expect(403)
  const url = '/api/default/chats/' + chatId + '/messages/' + mine.id
  expect(writes).toEqual([
    {
      url,
      method: 'PUT',
      body: { text: input.text, linkPreview: false, linkPreviewHighQuality: false },
    },
    { url, method: 'DELETE', body: undefined },
  ])
})

it('forwards natively once and never retries a lost response', async () => {
  const { send, list, open, writes, controls } = await fixture()
  await list()
  await open()
  await send(forward()).expect(200)
  expect(writes).toEqual([
    {
      url: '/api/forwardMessage',
      method: 'POST',
      body: { session: 'default', chatId: destination, id: 'RESERVED1', messageId: other.id },
    },
  ])
  controls.timeout = true
  const input = forward()
  await send(input).expect(502)
  await send(input).expect(409)
  expect(writes).toHaveLength(2)
})

it('ignores mismatched events and keeps a deletion ahead of a stale edit', () => {
  const changes = messageChanges()
  const original: Message = {
    chatId: destination,
    id: 'false_222@g.us_ORIGINAL_123@lid',
    type: 'text',
    at: 10,
    from: 'them',
    text: 'Old',
    canReact: true,
  }
  const event = {
    id: 'false_222@g.us_EVENT_123@lid',
    from: destination,
    fromMe: false,
    timestamp: 200,
    body: 'Updated',
    editedMessageId: 'ORIGINAL',
  }
  changes.observe('message.edited', { ...event, from: '333@g.us' })
  expect(changes.apply(original)).toEqual(original)
  changes.observe('message.edited', event)
  expect(changes.apply(original)).toMatchObject({ edited: true, text: 'Updated' })
  changes.observe('message.revoked', { after: event, revokedMessageId: 'ORIGINAL' })
  changes.observe('message.edited', { ...event, timestamp: 400 })
  expect(changes.apply(original)).toMatchObject({ deleted: true, text: 'Message deleted' })
  expect(
    changes.apply({ ...original, id: 'false_222@g.us_ORIGINAL_444@lid' }).deleted,
  ).toBeUndefined()
})

it('does not offer forwarding for inaccessible media or editing for mentions', () => {
  const message: Message = {
    chatId,
    id: mine.id,
    type: 'attachment',
    at: 100,
    from: 'me',
    text: 'Photo',
    canReact: true,
  }
  expect(messageOptions(message)).toEqual({ edit: false, delete: true, forward: false })
  expect(messageOptions({ ...message, canViewPhoto: true }).forward).toBe(true)
  expect(messageOptions({ ...message, type: 'text', mentions: ['222@lid'] }).edit).toBe(false)
})
