import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import request from 'supertest'
import { createLive, createInbox, prepareUpload } from '@sift/whatsapp-adapter'
import { fileError, fileLimit, type Message } from '@sift/shared'
import { createLinkApp } from '../apps/api/src/link.js'
import { silentMp3 } from './audioFixture.js'

const chatId = '123@c.us'
const headers = { Host: 'localhost:3120', Origin: 'http://localhost:3120', 'X-Sift': 'pairing' }
const meta = (name: string) => ({
  name,
  chatId,
  operationId: randomUUID(),
  caption: 'Example caption',
})
const pdf = Buffer.from('%PDF-1.4\n%synthetic\n%%EOF')
const mime = 'application/pdf'
const name = 'example.pdf'
const documentMessage = {
  mimetype: mime,
  fileName: name,
  fileLength: pdf.length,
  fileSHA256: createHash('sha256').update(pdf).digest('base64'),
}
const row = {
  id: 'false_123@c.us_ABC',
  from: chatId,
  fromMe: false,
  hasMedia: true,
  body: 'Details',
  timestamp: 100,
  media: { mimetype: mime },
  _data: { Info: { ID: 'ABC' }, IsViewOnce: false, Message: { documentMessage } },
}

function fixture() {
  let downloaded: Buffer = pdf
  let urls = 'http://localhost:3000/api/files/default/ABC.pdf'
  let entries = [row]
  const gateway = vi.fn<typeof fetch>(async (url) => {
    const path = String(url)
    if (path.includes('/overview?')) return Response.json([{ id: chatId, name: 'Taylor' }])
    if (path.includes('downloadMedia=false')) return Response.json(entries)
    if (path.includes('downloadMedia=true'))
      return Response.json({ ...row, media: { ...row.media, url: urls } })
    if (path.endsWith('/files/default/ABC.pdf'))
      return new Response(new Uint8Array(downloaded), { headers: { 'Content-Type': mime } })
    throw Error('unexpected request')
  })
  const sends = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ id: 'UPLOAD123' }))
    .mockResolvedValueOnce(Response.json({ id: 'true_123@c.us_UPLOAD123' }))
  const app = request(
    createLinkApp(
      { status: async () => 'connected', start: vi.fn(), unlink: vi.fn(), qr: vi.fn() },
      { setup: async () => false, authenticate: async () => true },
      Date.now,
      createInbox('fixture', gateway),
      createLive('fixture', sends),
    ),
  )
  async function login() {
    const res = await app
      .post('/api/link/login')
      .set(headers)
      .send({ passphrase: 'fictional testing only' })
      .expect(200)
    return { ...headers, Cookie: res.headers['set-cookie'][0].split(';')[0] }
  }
  const history = async (auth: typeof headers) => {
    await app.get('/api/link/personal').set(auth).expect(200)
    return app.post('/api/link/history').set(auth).send({ chatId }).expect(200)
  }
  return {
    app,
    login,
    history,
    sends,
    gateway,
    setBytes: (value: Buffer) => (downloaded = value),
    setUrl: (value: string) => (urls = value),
    setRows: (value: typeof entries) => (entries = value),
  }
}

it('confines group downloads and upload acknowledgements to their original group', async () => {
  const chatId = '123@g.us'
  const item = { ...row, from: chatId, id: 'false_123@g.us_ABC_555@lid' }
  let fetched = item.id
  const inbox = createInbox('fixture', async (url) => {
    if (String(url).endsWith('ABC.pdf'))
      return new Response(new Uint8Array(pdf), { headers: { 'Content-Type': mime } })
    if (String(url).includes('downloadMedia=true'))
      return Response.json({
        ...item,
        id: fetched,
        media: { mimetype: mime, url: 'http://localhost:3000/api/files/default/ABC.pdf' },
      })
    return Response.json([item])
  })
  let load: import('@sift/whatsapp-adapter').PhotoLoader | undefined
  const page = await inbox.history({ chatId }, true, (_, loader) => {
    load = loader
  })
  expect(page.messages[0]).toMatchObject({ type: 'attachment', file: { name } })
  expect((await load!(() => true))?.bytes).toEqual(pdf)
  fetched = 'false_999@g.us_ABC_555@lid'
  expect(await load!(() => true)).toBeUndefined()
  for (const destination of [chatId, '999@g.us']) {
    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ id: 'UPLOAD123' }))
      .mockResolvedValueOnce(Response.json({ id: 'true_' + destination + '_UPLOAD123_555@lid' }))
    const live = createLive('fixture', send)
    const input = await prepareUpload({ ...meta(name), chatId }, new Blob([pdf], { type: mime }))
    const result = await live.send(input!, () => true)
    expect(JSON.parse(String(send.mock.calls[1][1]?.body)).chatId).toBe(chatId)
    if (destination === chatId)
      expect(result).toMatchObject({ chatId, canReact: true, canQuote: true })
    else expect(result).toBeNull()
  }
})

it('sends one bounded inline file from an opened personal chat with a validated operation ID', async () => {
  const { app, login, history, sends } = fixture()
  const input = meta(name)
  const send = (auth: typeof headers, body: object = input, bytes = pdf) =>
    app
      .post('/api/link/attachment')
      .set(auth)
      .field('meta', JSON.stringify(body))
      .attach('file', bytes, { filename: 'upload', contentType: mime })
  await send(headers).expect(401)
  const auth = await login()
  await send(auth).expect(403)
  await history(auth)
  await send(await login()).expect(403)
  await send(auth, { ...input, chatId: '123@g.us' }).expect(403)
  await send(auth, { ...input, replyTo: 'unknown' }).expect(403)
  await send(auth, { ...input, name: '../bad.pdf' }).expect(422)
  await send(auth, { ...input, url: 'https://example.org' }).expect(422)
  await send(auth, input, Buffer.from('bad bytes')).expect(422)
  expect(sends).not.toHaveBeenCalled()
  const response = await send(auth).expect(200).expect('Cache-Control', 'no-store')
  expect(response.body).toMatchObject({
    id: 'true_123@c.us_UPLOAD123',
    operationId: input.operationId,
    type: 'attachment',
    from: 'me',
    delivery: 'sent',
  })
  expect(response.text).not.toContain(pdf.toString('base64'))
  expect(String(sends.mock.calls[1][0])).toBe('http://sift-gateway:3000/api/sendFile')
  expect(JSON.parse(String(sends.mock.calls[1][1]?.body))).toEqual({
    chatId,
    session: 'default',
    caption: input.caption,
    id: 'UPLOAD123',
    file: { filename: name, mimetype: mime, data: pdf.toString('base64') },
  })
  await send(auth).expect(502)
  expect(sends).toHaveBeenCalledTimes(2)
})

it('routes verified formats, limits size and keeps audio as a named file', async () => {
  const jpeg = readFileSync('apps/web/public/beach.jpg')
  const mp4 = Buffer.from('000000186674797069736f6d0000020069736f6d6d703432', 'hex')
  const wav = Buffer.from(
    '524946462400000057415645666d74201000000001000100401f0000803e0000020010006461746100000000',
    'hex',
  )
  for (const [file, type, bytes, method] of [
    ['pic.jpg', 'image/jpeg', jpeg, 'sendImage'],
    ['clip.mp4', 'video/mp4', mp4, 'sendVideo'],
    ['sound.wav', 'audio/wav', wav, 'sendFile'],
    ['note.txt', 'text/plain', Buffer.from('fictional'), 'sendFile'],
  ] as const) {
    const input = await prepareUpload(meta(file), new Blob([new Uint8Array(bytes)], { type }))
    expect(input?.method, file).toBe(method)
    expect(input?.file.mimetype).toBe(type)
  }
  expect(fileError({ name: 'photo.png', size: fileLimit, type: 'image/png' })).toContain('8 MiB')
  expect(fileError({ name: 'clip.mp4', size: fileLimit + 1, type: 'video/mp4' })).toContain(
    '16 MiB',
  )
  expect(await prepareUpload(meta('note.txt'), new Blob(['a\0b']))).toBeUndefined()
  expect(await prepareUpload(meta('note.exe'), new Blob(['test']))).toBeUndefined()
  expect(await prepareUpload(meta(name), new Blob([pdf], { type: 'image/jpeg' }))).toBeUndefined()
})

function opusHeader() {
  const data = Buffer.alloc(47)
  data.write('OggS')
  data[26] = 1
  data[27] = 19
  data.write('OpusHead', 28)
  return data
}

it('requires verified audio and explicit voice metadata for a converted voice send', async () => {
  const { app, login, history, sends } = fixture()
  const auth = await login()
  await history(auth)
  const input = { ...meta('voice.ogg'), caption: '', voice: true }
  const bytes = opusHeader()
  const send = (body: object, data: Buffer = bytes) =>
    app
      .post('/api/link/attachment')
      .set(auth)
      .field('meta', JSON.stringify(body))
      .attach('file', data, { filename: 'upload', contentType: 'audio/ogg' })
  await send({ ...input, caption: 'unexpected' }).expect(422)
  await send({ ...input, name: 'voice.webm' }).expect(422)
  await send(input, pdf).expect(422)
  expect(sends).not.toHaveBeenCalled()
  const result = await send(input).expect(200)
  expect(result.body).toMatchObject({
    text: 'Voice note',
    voice: true,
    operationId: input.operationId,
  })
  expect(String(sends.mock.calls[1][0])).toMatch(/\/sendVoice$/)
  expect(JSON.parse(String(sends.mock.calls[1][1]?.body))).toEqual({
    session: 'default',
    chatId,
    id: 'UPLOAD123',
    convert: true,
    file: { filename: 'voice.ogg', mimetype: 'audio/ogg', data: bytes.toString('base64') },
  })
  await send(input).expect(502)
  expect(sends).toHaveBeenCalledTimes(2)
})

it('reopens named audio using only the verified gateway suffix for its type', async () => {
  for (const [name, mime, suffix, responseType, bytes] of [
    ['song.mp3', 'audio/mpeg', 'mpga', 'audio/mpeg', silentMp3()],
    ['music.ogg', 'audio/ogg', 'oga', 'audio/ogg', opusHeader()],
    [
      'sound.wav',
      'audio/wav',
      'wav',
      'audio/wave',
      Buffer.from(
        '524946462400000057415645666d74201000000001000100401f0000803e0000020010006461746100000000',
        'hex',
      ),
    ],
  ] as const) {
    const documentMessage = {
      fileName: name,
      mimetype: mime,
      fileLength: bytes.length,
      fileSHA256: createHash('sha256').update(bytes).digest('base64'),
    }
    const sent = {
      ...row,
      fromMe: true,
      id: 'true_123@c.us_ABC',
      media: { mimetype: mime },
      _data: {
        ...row._data,
        Message: { documentWithCaptionMessage: { message: { documentMessage } } },
      },
    }
    const base = 'http://localhost:3000/api/files/default/ABC.'
    let url = base + suffix
    const transport = vi.fn<typeof fetch>(async (path) => {
      if (String(path).includes('downloadMedia=false')) return Response.json([sent])
      if (String(path).includes('downloadMedia=true'))
        return Response.json({ ...sent, media: { ...sent.media, url } })
      expect(String(path)).toBe('http://sift-gateway:3000/api/files/default/ABC.' + suffix)
      return new Response(new Uint8Array(bytes), { headers: { 'Content-Type': responseType } })
    })
    let load: import('@sift/whatsapp-adapter').PhotoLoader | undefined
    const page = await createInbox('fixture', transport).history({ chatId }, false, (_, open) => {
      load = open
    })
    expect(page.messages[0]).toMatchObject({ file: { name, mime } })
    expect(page.messages[0]).not.toHaveProperty('voice')
    expect(transport).toHaveBeenCalledTimes(1)
    expect(await load?.(() => true), name).toEqual({ name, type: mime, bytes })
    url = base + (suffix === 'mpga' ? 'oga' : 'mpga')
    expect(await load?.(() => true)).toBeUndefined()
    expect(transport).toHaveBeenCalledTimes(4)
  }
})

it('opens an eligible incoming voice note only on demand, without sending a played receipt', async () => {
  const bytes = opusHeader()
  const mimetype = 'audio/ogg; codecs=opus'
  const audioMessage = {
    PTT: true,
    mimetype,
    fileLength: bytes.length,
    fileSHA256: createHash('sha256').update(bytes).digest('base64'),
    viewOnce: false,
  }
  const incoming = {
    ...row,
    body: '',
    media: { mimetype },
    _data: { ...row._data, Message: { audioMessage } },
  }
  const fetchVoice = vi.fn<typeof fetch>(async (url) => {
    if (String(url).includes('downloadMedia=false')) return Response.json([incoming])
    if (String(url).includes('downloadMedia=true'))
      return Response.json({
        ...incoming,
        media: { mimetype, url: 'http://localhost:3000/api/files/default/ABC.oga' },
      })
    expect(String(url)).toBe('http://sift-gateway:3000/api/files/default/ABC.oga')
    return new Response(new Uint8Array(bytes), { headers: { 'Content-Type': mimetype } })
  })
  const inbox = createInbox('fixture', fetchVoice)
  let open: import('@sift/whatsapp-adapter').PhotoLoader | undefined
  const history = () =>
    inbox.history({ chatId }, false, (_, load) => {
      open = load
    })
  expect((await history()).messages[0]).toMatchObject({
    voice: true,
    text: 'Voice note',
    file: { name: 'Voice note.ogg', mime: 'audio/ogg' },
  })
  expect(fetchVoice).toHaveBeenCalledTimes(1)
  expect((await open?.(() => true))?.bytes).toEqual(bytes)
  expect(fetchVoice).toHaveBeenCalledTimes(3)
  expect(fetchVoice.mock.calls.every(([, opts]) => opts?.method === 'GET')).toBe(true)
  audioMessage.viewOnce = true
  expect((await history()).messages[0]).not.toHaveProperty('file')
})

it('reconciles a lost attachment response against the same chat without retrying the upload', async () => {
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ id: 'FRESH123' }))
    .mockRejectedValueOnce(Error('lost'))
  const live = createLive('fixture', transport)
  const input = await prepareUpload(meta(name), new Blob([pdf], { type: mime }))
  await expect(live.send(input!, () => true)).rejects.toThrow()
  expect(await live.send(input!, () => true)).toBeNull()
  const echoed: Message = {
    type: 'attachment',
    text: 'Document',
    chatId,
    id: 'true_200@lid_FRESH123',
    from: 'me',
    at: 1,
  }
  const other = { ...echoed, chatId: '999@lid' }
  live.correlate([echoed, other])
  expect(echoed.operationId).toBe(input!.operationId)
  expect(other.operationId).toBeUndefined()
  expect(transport).toHaveBeenCalledTimes(2)
})

it.each(['', 'Notes'])(
  'reopens a synced outgoing document with caption "%s" on demand',
  async (caption) => {
    const sent = {
      ...row,
      id: 'true_123@c.us_ABC',
      fromMe: true,
      body: caption,
      _data: {
        ...row._data,
        Message: {
          documentWithCaptionMessage: {
            message: { documentMessage: { ...documentMessage, caption, viewOnce: false } },
          },
        },
      },
    }
    const fetchFile = vi.fn<typeof fetch>(async (url) => {
      if (String(url).includes('downloadMedia=false')) return Response.json([sent])
      if (String(url).includes('downloadMedia=true'))
        return Response.json({
          ...sent,
          media: { mimetype: mime, url: 'http://localhost:3000/api/files/default/ABC.pdf' },
        })
      return new Response(new Uint8Array(pdf), { headers: { 'Content-Type': mime } })
    })
    const inbox = createInbox('fixture', fetchFile)
    let open: import('@sift/whatsapp-adapter').PhotoLoader | undefined
    const history = () =>
      inbox.history({ chatId }, false, (_, load) => {
        open = load
      })
    expect((await history()).messages[0]).toMatchObject({
      from: 'me',
      file: { name, size: pdf.length, mime },
    })
    expect(fetchFile).toHaveBeenCalledTimes(1)
    expect((await open?.(() => true))?.bytes).toEqual(pdf)
    sent._data.Message.documentWithCaptionMessage.message.documentMessage.viewOnce = true
    expect((await history()).messages[0]).not.toHaveProperty('file')
  },
)

it('keeps documents on demand, checks hashes and ignores external URLs, view-once and other sessions', async () => {
  const { app, login, history, gateway, setBytes, setUrl, setRows } = fixture()
  const auth = await login()
  const open = (h: typeof headers) =>
    app.post('/api/link/file').set(h).send({ chatId, messageId: row.id })
  await open(auth).expect(403)
  const page = await history(auth)
  expect(page.body.messages[0].file).toEqual({ name, size: pdf.length, mime })
  expect(page.text).not.toContain(documentMessage.fileSHA256)
  expect(gateway).toHaveBeenCalledTimes(2)
  await open(await login()).expect(403)
  const res = await open(auth)
    .expect(200)
    .expect('Content-Disposition', 'attachment')
    .expect('Cache-Control', 'no-store')
  expect(res.body).toEqual(pdf)
  setBytes(Buffer.alloc(pdf.length))
  await open(auth).expect(404)
  setUrl('https://example.org/ABC.pdf')
  const before = gateway.mock.calls.length
  await open(auth).expect(404)
  expect(gateway.mock.calls.length).toBe(before + 1)
  setRows([{ ...row, _data: { ...row._data, IsViewOnce: true } }])
  expect((await history(auth)).body.messages[0].file).toBeUndefined()
  await open(auth).expect(403)
})
