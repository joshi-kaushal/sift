import { createHash } from 'node:crypto'
import { z } from 'zod'
import { normalizedMime, type PhotoPreview } from '@sift/shared'
import { mediaToken } from './activity.js'
import type { gateway } from './device.js'

type Call = ReturnType<typeof gateway>
const mime = z.enum(['image/jpeg', 'image/png'])
const integrity = z.object({
  viewOnce: z.literal(false).optional(),
  fileSHA256: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
})
const imageMessage = integrity.extend({
  JPEGThumbnail: z.string().max(43692).optional().catch(undefined),
  mimetype: mime,
  fileLength: z
    .number()
    .int()
    .positive()
    .max(8 * 1024 * 1024),
})
const stickerMessage = integrity.extend({
  mimetype: z.literal('image/webp'),
  fileLength: z
    .number()
    .int()
    .positive()
    .max(1024 * 1024),
})
const photo = z.object({
  id: z.string().max(256),
  fromMe: z.boolean(),
  isGroupStatus: z.literal(false).nullish(),
  hasMedia: z.literal(true),
  replyTo: z.object({ hasMedia: z.literal(false) }).nullish(),
  media: z.object({ mimetype: z.string(), url: z.string().nullish() }),
  _data: z.object({
    Info: z.object({ ID: z.string().regex(/^[a-zA-Z0-9-]{1,128}$/) }),
    IsViewOnce: z.literal(false),
    IsViewOnceV2: z.literal(false).optional(),
    IsViewOnceV2Extension: z.literal(false).optional(),
    Message: z.object({
      imageMessage: imageMessage.optional(),
      stickerMessage: stickerMessage.optional(),
      viewOnceMessage: z.never().nullish(),
      viewOnceMessageV2: z.never().nullish(),
      viewOnceMessageV2Extension: z.never().nullish(),
    }),
  }),
})

function identify(raw: unknown, chatId: string) {
  const parsed = photo.safeParse(raw)
  if (!parsed.success) return
  const { id, fromMe, media, _data } = parsed.data
  const token = mediaToken(id, chatId, fromMe)
  const { imageMessage, stickerMessage } = _data.Message
  if (imageMessage && stickerMessage) return
  const image = imageMessage ?? stickerMessage
  if (!image || token !== _data.Info.ID || media.mimetype !== image.mimetype) return
  return { id, token, image, url: media.url }
}

// Capture only the identity and integrity metadata from a listed chat's history.
// GOWS looks up a single message by token alone, even with a chat in the route.
export function photoLoader(
  call: Call,
  chatId: string,
  raw: unknown,
  preview?: (value: PhotoPreview) => void,
) {
  const info = identify(raw, chatId)
  if (!info) return
  const { mimetype, fileLength, fileSHA256 } = info.image
  if (preview && 'JPEGThumbnail' in info.image && info.image.JPEGThumbnail) {
    const thumbnail = embeddedJpeg(info.image.JPEGThumbnail)
    if (thumbnail) preview(thumbnail)
  }
  return load(call, chatId, info.id, info.token, { mimetype, fileLength, fileSHA256 })
}
export type PhotoLoader = (
  allowed: () => boolean,
) => Promise<{ type: string; bytes: Buffer; name?: string } | undefined>

// Read the JPEG frame dimensions before exposing a small, already synced preview.
// Missing or unsupported metadata never prevents opening the original.
function embeddedJpeg(jpeg: string): PhotoPreview | undefined {
  const bytes = Buffer.from(jpeg, 'base64')
  if (
    bytes.length < 13 ||
    bytes.length > 32 * 1024 ||
    bytes.toString('base64') !== jpeg ||
    bytes.readUInt16BE(0) !== 0xffd8 ||
    bytes.readUInt16BE(bytes.length - 2) !== 0xffd9
  )
    return
  let pos = 2
  while (pos + 4 <= bytes.length && bytes[pos] === 0xff) {
    const marker = bytes[pos + 1]
    const length = bytes.readUInt16BE(pos + 2)
    if (length < 2 || pos + 2 + length > bytes.length || marker === 0xda) return
    if (marker === 0xc0 || marker === 0xc2) {
      if (length < 8) return
      const height = bytes.readUInt16BE(pos + 5)
      const width = bytes.readUInt16BE(pos + 7)
      if (width && height && width <= 512 && height <= 512) return { jpeg, width, height }
      return
    }
    pos += 2 + length
  }
}

function load(
  call: Call,
  chatId: string,
  id: string,
  token: string,
  image: NonNullable<ReturnType<typeof identify>>['image'],
) {
  const path = 'default/chats/' + encodeURIComponent(chatId) + '/messages/' + encodeURIComponent(id)
  const { mimetype: type, fileLength, fileSHA256 } = image
  return async (allowed: () => boolean) => {
    const current = identify(await (await call(path + '?downloadMedia=true')).json(), chatId)
    if (
      !allowed() ||
      current?.id !== id ||
      current.image.fileSHA256 !== fileSHA256 ||
      current.image.fileLength !== fileLength ||
      current.image.mimetype !== type
    )
      return
    // Never follow a gateway-provided URL. Only fetch this message's private file.
    const file = 'files/default/' + token
    const ext = type === 'image/jpeg' ? ['jpg', 'jpeg'] : type === 'image/webp' ? ['webp'] : ['png']
    const suffix = ext.find((s) => current.url === 'http://localhost:3000/api/' + file + '.' + s)
    if (!suffix) return
    const bytes = await privateBytes(
      call,
      file + '.' + suffix,
      type,
      fileLength,
      fileSHA256,
      allowed,
    )
    if (!bytes) return
    if (type === 'image/webp') return smallWebP(bytes) ? { type, bytes } : undefined
    const signature = type === 'image/jpeg' ? 'ffd8ff' : '89504e470d0a1a0a'
    if (bytes.toString('hex', 0, signature.length / 2) !== signature) return
    return { type, bytes }
  }
}

// Bound the canvas before handing a static or animated WebP to the browser decoder.
function smallWebP(bytes: Buffer) {
  if (
    bytes.length < 26 ||
    bytes.toString('latin1', 0, 4) !== 'RIFF' ||
    bytes.readUInt32LE(4) !== bytes.length - 8 ||
    bytes.toString('latin1', 8, 12) !== 'WEBP'
  )
    return false
  const chunk = bytes.readUInt32LE(16)
  if (chunk > bytes.length - 20) return false
  switch (bytes.toString('latin1', 12, 16)) {
    case 'VP8X':
      return chunk === 10 && bytes.readUIntLE(24, 3) < 512 && bytes.readUIntLE(27, 3) < 512
    case 'VP8L': {
      if (chunk < 5 || bytes[20] !== 0x2f) return false
      const dimensions = bytes.readUInt32LE(21)
      return (dimensions & 0x3fff) < 512 && ((dimensions >>> 14) & 0x3fff) < 512
    }
    case 'VP8 ': {
      if (chunk < 10 || bytes.readUIntBE(23, 3) !== 0x9d012a) return false
      const width = bytes.readUInt16LE(26) & 0x3fff
      const height = bytes.readUInt16LE(28) & 0x3fff
      return width > 0 && width <= 512 && height > 0 && height <= 512
    }
    default:
      return false
  }
}

export async function privateBytes(
  call: Call,
  path: string,
  type: string,
  fileLength: number,
  fileSHA256: string,
  allowed: () => boolean,
) {
  const response = await call(path, undefined, type)
  const reader = response.body?.getReader()
  if (!reader) return
  try {
    if (
      normalizedMime(response.headers.get('content-type') ?? '') !== type ||
      (response.headers.has('content-length') &&
        Number(response.headers.get('content-length')) !== fileLength)
    )
      return
    const bytes = Buffer.alloc(fileLength)
    let offset = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (offset + value.length > fileLength || !allowed()) return
      bytes.set(value, offset)
      offset += value.length
    }

    if (offset !== fileLength || createHash('sha256').update(bytes).digest('base64') !== fileSHA256)
      return
    return bytes
  } finally {
    await reader.cancel()
  }
}
