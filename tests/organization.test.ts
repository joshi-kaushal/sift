import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import request from 'supertest'
import { expect, it, vi } from 'vitest'
import { pinLimit } from '@sift/shared'
import { createInbox, createLive } from '@sift/whatsapp-adapter'
import { createLinkApp } from '../apps/api/src/link.js'
import { activity } from '../packages/whatsapp-adapter/src/activity.js'

const chatId = '123@c.us'
const group = '456@g.us'
const pin = { chatId, setting: 'pinned', enabled: true } as const
const archive = { ...pin, setting: 'archived' } as const
const mute = { ...pin, setting: 'muted' } as const

it('isolates encrypted preferences by account, survives restart and clears on unlink', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sift-organize-'))
  try {
    const path = join(dir, 'settings')
    const start = (id = '999@c.us') => {
      const live = createLive('fictional', fetch, undefined, path)
      live.bindAccount(id)
      return live
    }
    const first = start()
    expect(first.preferences.reads).toEqual({ personal: true, group: true })
    first.preferences.setRead({ kind: 'group', enabled: false })
    expect(readFileSync(path + '.reads', 'utf8')).not.toMatch(/personal|group/)
    first.preferences.change(pin)
    first.preferences.change(mute)
    first.preferences.change({ ...archive, chatId: group })
    expect(readFileSync(path, 'utf8')).not.toMatch(/123@|456@|muted|pinned/)
    expect(start().preferences.get(chatId)).toEqual({ pinned: true, muted: true, archived: false })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const different = start('888@lid')
      expect(different.preferences.get(chatId)).toBeUndefined()
      expect(different.preferences.reads).toEqual({ personal: false, group: false })
    } finally {
      warn.mockRestore()
    }
    const restored = start()
    expect(restored.preferences.reads).toEqual({ personal: true, group: false })
    expect(restored.preferences.ids('Groups', 'archived')).toEqual([group])
    restored.reset()
    expect(existsSync(path + '.reads')).toBe(false)
    expect(existsSync(path)).toBe(false)
    expect(start().preferences.get(chatId)).toBeUndefined()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

it('retrieves missing pins by exact ID without moving the gateway cursor or crossing scopes', async () => {
  const prefs = createLive('fictional').preferences
  prefs.change(pin)
  prefs.change({ ...archive, chatId: group })
  const rows = Array.from({ length: 29 }, (_, i) => ({ id: String(i) + '@lid' }))
  const source = createInbox('fictional', async (url, init) => {
    if (init?.method === 'POST') {
      expect(String(url)).toMatch(/default\/chats\/overview$/)
      const { filter, pagination } = JSON.parse(String(init.body))
      expect(pagination).toEqual({ offset: 0, limit: 1, merge: true })
      expect(filter.ids).toHaveLength(1)
      return Response.json([{ id: filter.ids[0] }, { id: '777@lid' }, { id: '999@g.us' }])
    }
    return Response.json([...rows, { id: group }])
  })
  const page = await source.overview(0, 'All', undefined, prefs)
  expect(page.next).toBe(30)
  expect(page.chats).toHaveLength(30)
  expect(page.chats.at(-1)).toMatchObject({ id: chatId, preferences: { pinned: true } })
  expect((await source.overview(0, 'Groups', undefined, prefs)).chats).toEqual([])
  expect((await source.overview(0, 'Personal', undefined, prefs, true)).chats).toEqual([])
  expect(
    (await source.overview(0, 'Groups', undefined, prefs, true)).chats.map((c) => c.id),
  ).toEqual([group])
})

it('keeps recent chats usable when the gateway cannot resolve older pins', async () => {
  const prefs = createLive('fixture').preferences
  prefs.change(pin)
  const inbox = createInbox('fixture', async (_, init) =>
    init?.method === 'POST'
      ? new Response(null, { status: 503 })
      : Response.json([{ id: '888@lid' }]),
  )
  const page = await inbox.overview(0, 'Personal', undefined, prefs)
  expect(page.missingSavedChats).toBe(true)
  expect(page.chats.map((chat) => chat.id)).toEqual(['888@lid'])
})

it('silences badges independently without reading messages and unpins on archive', () => {
  const prefs = createLive('fictional').preferences
  const events = activity()
  events.observe('message.any', { id: 'false_123@c.us_ABC', from: chatId, fromMe: false })
  events.observe('message.any', { id: 'false_456@g.us_DEF_777@lid', from: group, fromMe: false })
  expect(events.unreadChats(prefs.quiet)).toEqual({ personal: 1, group: 1 })
  prefs.change(pin)
  prefs.change(mute)
  prefs.change({ ...archive, chatId: group })
  expect(events.unreadChats(prefs.quiet)).toEqual({ personal: 0, group: 0 })
  expect(events.count(chatId)).toBe(1)
  expect(prefs.change(archive)).toEqual({ archived: true, pinned: false, muted: true })
  expect(prefs.change(pin)).toBeNull()
  prefs.change({ ...archive, enabled: false })
  prefs.change({ ...mute, enabled: false })
  expect(events.unreadChats(prefs.quiet)).toEqual({ personal: 1, group: 0 })
  expect(prefs.get(chatId)).toBeUndefined()
})

it('limits pins without evicting another chat and pages through archived groups', async () => {
  const prefs = createLive('fictional').preferences
  for (let i = 0; i < pinLimit; i++) prefs.change({ ...pin, chatId: i + '@lid' })
  expect(prefs.change(pin)).toBeNull()
  for (let i = 1; i <= 31; i++) prefs.change({ ...archive, chatId: i + '@g.us' })
  const inbox = createInbox('fictional', async (_, init) =>
    Response.json(JSON.parse(String(init?.body)).filter.ids.map((id: string) => ({ id }))),
  )
  const page = await inbox.overview(0, 'Groups', undefined, prefs, true)
  expect(page.next).toBe(30)
  const next = await inbox.overview(30, 'Groups', undefined, prefs, true)
  expect(next.next).toBeNull()
  expect(new Set([...page.chats, ...next.chats].map((c) => c.id)).size).toBe(31)
})

it('organizes only listed chats in the signed-in browser and never sends a WhatsApp write', async () => {
  const gateway = vi.fn<typeof fetch>(async () => Response.json([{ id: chatId }]))
  const device = {
    status: vi.fn(async () => 'connected' as const),
    start: vi.fn(),
    qr: vi.fn(),
    unlink: vi.fn(),
  }
  const owner = { setup: async () => false, authenticate: async () => true }
  const app = request(
    createLinkApp(
      device,
      owner,
      Date.now,
      createInbox('fixture', gateway),
      createLive('fixture', gateway),
    ),
  )
  const headers = { Host: 'localhost:3120', Origin: 'http://localhost:3120', 'X-Sift': 'pairing' }
  const login = async () => {
    const result = await app
      .post('/api/link/login')
      .set(headers)
      .send({ passphrase: 'fictional passphrase' })
      .expect(200)
    return { ...headers, Cookie: result.headers['set-cookie'][0].split(';')[0] }
  }
  const change = (auth: typeof headers, input: object) =>
    app.post('/api/link/organize').set(auth).send(input)
  await change(headers, pin).expect(401)
  const first = await login()
  await change(first, pin).expect(403)
  await app.get('/api/link/personal').set(first).expect(200)
  await change(first, { ...pin, chatId: 'status@broadcast' }).expect(400)
  await change(first, { ...pin, enabled: 'true' }).expect(400)
  await change(first, { ...pin, chatId: group }).expect(403)
  await change(first, pin).expect(200)
  await change(first, pin).expect(200)
  const second = await login()
  await change(second, mute).expect(403)
  const other = await app.get('/api/link/personal').set(second).expect(200)
  expect(other.body.chats[0].preferences.pinned).toBe(true)
  await change(second, archive).expect(200)
  expect((await app.get('/api/link/personal').set(first)).body.chats).toHaveLength(0)
  expect(gateway.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true)
  await app.post('/api/link/signout').set(first).send({}).expect(200)
  await change(first, mute).expect(401)
})
