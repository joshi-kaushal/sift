import { createHash } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import request from 'supertest'
import { createInbox, personalChange } from '@sift/whatsapp-adapter'
import { createLinkApp } from '../apps/api/src/link.js'
import { activity } from '../packages/whatsapp-adapter/src/activity.js'
import { photoLoader } from '../packages/whatsapp-adapter/src/photo.js'
import { gateway } from '../packages/whatsapp-adapter/src/device.js'
import type { Message } from '@sift/shared'

const chatId = '101@lid'
const peer = '112@c.us'
const bytes = Buffer.from('ffd8ff123456ffd9', 'hex')
const mimetype = 'image/jpeg'
const jpegHeader = Buffer.from('ffd8ffc0000b080040006001011100ffd9', 'hex').toString('base64')
const imageMessage = {
  JPEGThumbnail: jpegHeader,
  mimetype,
  fileLength: bytes.length,
  fileSHA256: createHash('sha256').update(bytes).digest('base64'),
}
const photo = {
  id: 'false_' + peer + '_ABC',
  from: peer,
  fromMe: false,
  timestamp: 1800000000,
  body: 'Snapshot',
  hasMedia: true,
  media: { mimetype, url: null },
  _data: { Info: { ID: 'ABC' }, IsViewOnce: false, Message: { imageMessage } },
}
const path = 'files/default/ABC.jpg'
const loaded = { ...photo, media: { mimetype, url: 'http://localhost:3000/api/' + path } }
const file = (data = bytes, type = mimetype) =>
  new Response(data, { headers: { 'Content-Type': type } })

it('loads only verified WebP stickers from the matching group history row', async () => {
  const group = '321@g.us'
  const type = 'image/webp'
  const webp = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64')
  const stickerMessage = {
    mimetype: type,
    fileLength: webp.length,
    fileSHA256: createHash('sha256').update(webp).digest('base64'),
  }
  const row = {
    ...photo,
    id: 'true_321@g.us_ABC_123@lid',
    fromMe: true,
    from: group,
    to: '123@lid',
    body: '',
    media: { mimetype: type },
    _data: { ...photo._data, Message: { stickerMessage } },
  }
  const original = {
    ...row,
    media: { ...row.media, url: 'http://localhost:3000/api/files/default/ABC.webp' },
  }
  let downloads = 0
  const inbox = createInbox('fixture', async (url) => {
    if (String(url).endsWith('downloadMedia=true')) return Response.json(original)
    if (String(url).endsWith('ABC.webp')) {
      downloads++
      return file(webp, type)
    }
    return Response.json([row])
  })
  const register = vi.fn()
  const page = await inbox.history({ chatId: group }, true, register)
  expect(page.messages[0]).toMatchObject({
    text: 'Sticker',
    sticker: true,
    canViewPhoto: true,
    from: 'me',
  })
  expect(downloads).toBe(0)
  expect(await register.mock.calls[0][1](() => true)).toEqual({ bytes: webp, type })
  expect(downloads).toBe(1)
  const call = gateway('fixture', vi.fn())
  for (const bad of [
    { ...row, _data: { ...row._data, IsViewOnce: true } },
    { ...row, replyTo: { hasMedia: true } },
    { ...row, media: { mimetype: 'image/jpeg' } },
    ...[{ viewOnce: true }, { fileLength: 1048577 }, { mimetype: 'application/was' }].map(
      (extra) => ({
        ...row,
        _data: { ...row._data, Message: { stickerMessage: { ...stickerMessage, ...extra } } },
      }),
    ),
  ])
    expect(photoLoader(call, group, bad)).toBeUndefined()
  expect(photoLoader(call, '999@g.us', row)).toBeUndefined()
  for (const variant of ['oversize', 'invalid', 'bad hash']) {
    const data = Buffer.from(webp)
    if (variant === 'oversize') data.writeUInt16LE(513, 26)
    else data.fill(0, 0, 4)
    const metadata = {
      ...stickerMessage,
      fileSHA256:
        variant === 'bad hash'
          ? stickerMessage.fileSHA256
          : createHash('sha256').update(data).digest('base64'),
    }
    const record = {
      ...original,
      _data: { ...row._data, Message: { stickerMessage: metadata } },
    }
    const source = gateway('fixture', async (url) =>
      String(url).endsWith('.webp') ? file(data, type) : Response.json(record),
    )
    const load = photoLoader(source, group, record)
    expect(load).toBeDefined()
    expect(await load!(() => true)).toBeUndefined()
  }
})

it('limits photo access to the browser, conversation and history item and rechecks revocation', async () => {
  const device = {
    status: async () => 'connected' as const,
    start: vi.fn(),
    qr: vi.fn(),
    unlink: vi.fn(),
  }
  let downloads = 0
  const revoke = vi.fn<() => Promise<void>>()
  const inbox = createInbox('fixture', async (url, init) => {
    expect(init?.method).toBe('GET')
    expect(init?.redirect).toBe('error')
    if (String(url).includes('overview')) return Response.json([{ id: chatId, lastMessage: photo }])
    if (String(url).includes('downloadMedia=false')) return Response.json([photo])
    if (String(url).endsWith('/messages/' + encodeURIComponent(photo.id) + '?downloadMedia=true')) {
      downloads++
      return Response.json(loaded)
    }
    expect(url).toBe('http://sift-gateway:3000/api/' + path)
    await revoke()
    return file()
  })
  const app = request(
    createLinkApp(
      device,
      { setup: async () => false, authenticate: async () => true },
      Date.now,
      inbox,
    ),
  )
  const headers = { Host: 'localhost:3120', Origin: 'http://localhost:3120', 'X-Sift': 'pairing' }
  const input = { chatId, messageId: photo.id }
  const login = async () => {
    const result = await app
      .post('/api/link/login')
      .set(headers)
      .send({ passphrase: 'fictional testing only' })
      .expect(200)
    return { ...headers, Cookie: result.headers['set-cookie'][0].split(';')[0] }
  }
  await app.post('/api/link/photo').set(headers).send(input).expect(401)
  const auth = await login()
  const open = (body: object = input) => app.post('/api/link/photo').set(auth).send(body)
  const unlisted = await app.post('/api/link/history').set(auth).send({ chatId }).expect(200)
  expect(unlisted.text).not.toContain(jpegHeader)
  const overview = await app.get('/api/link/personal').set(auth).expect(200)
  expect(overview.text).not.toContain(jpegHeader)
  await open().expect(403)
  const page = await app.post('/api/link/history').set(auth).send({ chatId }).expect(200)
  expect(page.body.messages[0]).toMatchObject({
    canViewPhoto: true,
    text: 'Photo · Snapshot',
    preview: { jpeg: jpegHeader, width: 96, height: 64 },
  })
  expect(page.headers['cache-control']).toBe('no-store')
  expect(page.text).not.toContain(imageMessage.fileSHA256)
  await open({ ...input, chatId: '102@lid' }).expect(403)
  await open({ ...input, messageId: '../ABC' }).expect(403)
  await open({ ...input, url: 'http://example.org' }).expect(400)
  await app
    .post('/api/link/photo')
    .set(await login())
    .send(input)
    .expect(403)
  expect(downloads).toBe(0)
  const result = await open()
    .expect(200)
    .expect('Cache-Control', 'no-store')
    .expect('Content-Type', mimetype)
  expect(result.body).toEqual(bytes)
  expect(downloads).toBe(1)
  revoke.mockImplementationOnce(async () => {
    await app.post('/api/link/signout').set(auth).send({}).expect(200)
  })
  await open().expect(404)
  await open().expect(401)
})

it('does not request view-once, oversized, quoted media or unsupported images', () => {
  const call = gateway('fixture', vi.fn())
  for (const bad of [
    { ...photo, _data: { ...photo._data, IsViewOnce: true } },
    { ...photo, _data: { ...photo._data, IsViewOnceV2: true } },
    { ...photo, replyTo: { hasMedia: true } },
    { ...photo, media: { mimetype: 'image/svg+xml' } },
    ...[{ fileLength: 8388609 }, { viewOnce: true }, { fileSHA256: null }].map((extra) => ({
      ...photo,
      _data: { ...photo._data, Message: { imageMessage: { ...imageMessage, ...extra } } },
    })),
  ])
    expect(photoLoader(call, chatId, bad)).toBeUndefined()
  expect(photoLoader(call, '123@g.us', photo)).toBeUndefined()
})

it('omits invalid previews without disabling the original photo', async () => {
  const invalid = [
    undefined,
    'not a jpeg',
    bytes.toString('base64'),
    'A'.repeat(44000),
    Buffer.from('ffd8ffc0000b080040ffff01011100ffd9', 'hex').toString('base64'),
    Buffer.from('ffd8ffe0000000000000000000ffd9', 'hex').toString('base64'),
  ]
  for (const JPEGThumbnail of invalid) {
    const item = {
      ...photo,
      _data: { ...photo._data, Message: { imageMessage: { ...imageMessage, JPEGThumbnail } } },
    }
    const inbox = createInbox('fixture', async () => Response.json([item]))
    const { messages } = await inbox.history({ chatId }, false, () => {})
    expect(messages[0]).toMatchObject({ canViewPhoto: true })
    expect(messages[0]).not.toHaveProperty('preview')
  }
})

it('exposes embedded previews for verified group photos', async () => {
  const from = '123@g.us'
  const item = { ...photo, from, id: 'false_123@g.us_ABC_555@lid' }
  const inbox = createInbox('fixture', async () => Response.json([item]))
  const { messages } = await inbox.history({ chatId: from }, true, () => {})
  expect(messages[0]).toMatchObject({ canViewPhoto: true, memberId: '555@lid' })
  expect(messages[0]).toHaveProperty('preview')
})

it('never attaches embedded previews to view-once photos or mismatched groups', async () => {
  const hidden = { ...photo, _data: { ...photo._data, IsViewOnce: true } }
  const group = { ...photo, from: '101@g.us' }
  for (const row of [hidden, group]) {
    const inbox = createInbox('fixture', async () => Response.json([row]))
    const { messages } = await inbox.history({ chatId: row.from }, true, () => {})
    expect(messages).toHaveLength(1)
    expect(messages[0]).not.toHaveProperty('preview')
    expect(messages[0]).not.toHaveProperty('canViewPhoto')
  }
})

it('rejects changed identity, arbitrary URLs, bad signatures, wrong sizes and digest mismatches', async () => {
  for (const wrong of [
    { ...loaded, id: 'false_112@c.us_DEF' },
    { ...loaded, media: { mimetype, url: 'https://example.org/' + path } },
    photo,
  ]) {
    const transport = vi.fn(async () => Response.json(wrong))
    const load = photoLoader(gateway('fixture', transport), chatId, photo)!
    expect(await load(() => true)).toBeUndefined()
    expect(transport).toHaveBeenCalledTimes(1)
  }
  for (const response of [
    file(Buffer.alloc(bytes.length)),
    file(bytes, 'text/plain'),
    file(bytes.subarray(0, 4)),
    file(Buffer.concat([bytes, bytes])),
    file(Buffer.from('ffd8ff000000ffd9', 'hex')),
  ]) {
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(loaded))
      .mockResolvedValueOnce(response)
    expect(
      await photoLoader(gateway('fixture', transport), chatId, photo)!(() => true),
    ).toBeUndefined()
  }
})

it('attaches an incoming personal reaction to the exact outgoing message and honors replacement, removal and expiry', () => {
  const state = activity()
  const target: Message = {
    id: 'true_' + peer + '_ONE',
    chatId,
    at: 1,
    from: 'me',
    type: 'text',
    text: 'Hello',
  }
  function react(text: string, timestamp: number, extra = {}) {
    personalChange(
      JSON.stringify({
        event: 'message.reaction',
        session: 'default',
        payload: {
          id: 'false_' + peer + '_R' + timestamp,
          from: peer,
          fromMe: false,
          timestamp,
          reaction: { messageId: target.id, text },
          ...extra,
        },
      }),
      false,
      state.observe,
    )
    state.decorate(target)
    return target.reaction
  }
  expect(react('👍🏽', 1)).toBe('👍🏽')
  expect(react('👍🏽', 1)).toBe('👍🏽')
  expect(state.count(chatId)).toBe(0)
  for (const extra of [
    { isGroupStatus: true },
    { from: '123@g.us' },
    { from: '102@lid' },
    { fromMe: true },
    { reaction: { messageId: target.id + '2', text: '😀' } },
  ])
    expect(react('😀', 2, extra)).toBe('👍🏽')
  expect(react('hello', 2)).toBe('👍🏽')
  expect(react('❤️', 3)).toBe('❤️')
  expect(react('', 4)).toBeUndefined()
  expect(react('❤️', 3)).toBeUndefined()
  expect(react('🎉', 5)).toBe('🎉')
  const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 31 * 86400000)
  try {
    state.decorate(target)
    expect(target.reaction).toBeUndefined()
  } finally {
    now.mockRestore()
  }
})
