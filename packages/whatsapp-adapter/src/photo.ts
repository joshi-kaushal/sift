import { createHash } from 'node:crypto'
import { z } from 'zod'
import { normalizedMime, personalId, type PhotoPreview } from '@sift/shared'
import type { gateway } from './device.js'

type Call = ReturnType<typeof gateway>
const mime = z.enum(['image/jpeg', 'image/png'])
const photo = z.object({
  id: z.string().max(256),
  fromMe: z.boolean(),
  isGroupStatus: z.literal(false).nullish(),
  hasMedia: z.literal(true),
  replyTo: z.object({ hasMedia: z.literal(false) }).nullish(),
  media: z.object({ mimetype: mime, url: z.string().nullish() }),
  _data: z.object({
    Info: z.object({ ID: z.string().regex(/^[a-zA-Z0-9-]{1,128}$/) }),
    IsViewOnce: z.literal(false),
    IsViewOnceV2: z.literal(false).optional(),
    IsViewOnceV2Extension: z.literal(false).optional(),
    Message: z.object({
      imageMessage: z.object({
        JPEGThumbnail: z.string().max(43692).optional().catch(undefined),
        viewOnce: z.literal(false).optional(),
        mimetype: mime,
        fileLength: z
          .number()
          .int()
          .positive()
          .max(8 * 1024 * 1024),
        fileSHA256: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
      }),
    }),
  }),
})

function identify(raw: unknown) {
  const parsed = photo.safeParse(raw)
  if (!parsed.success) return
  const { id, fromMe, media, _data } = parsed.data
  const [direction, peer, token, ...extra] = id.split('_')
  const image = _data.Message.imageMessage
  if (
    direction !== String(fromMe) ||
    !personalId.safeParse(peer).success ||
    token !== _data.Info.ID ||
    extra.length ||
    media.mimetype !== image.mimetype
  )
    return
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
  if (!personalId.safeParse(chatId).success) return
  const info = identify(raw)
  if (!info) return
  const { JPEGThumbnail, ...image } = info.image
  if (preview && JPEGThumbnail) {
    const thumbnail = embeddedJpeg(JPEGThumbnail)
    if (thumbnail) preview(thumbnail)
  }
  return load(call, chatId, info.id, info.token, image)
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
    const current = identify(await (await call(path + '?downloadMedia=true')).json())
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
    const ext = type === 'image/jpeg' ? ['jpg', 'jpeg'] : ['png']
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
    const signature = type === 'image/jpeg' ? 'ffd8ff' : '89504e470d0a1a0a'
    if (bytes.toString('hex', 0, signature.length / 2) !== signature) return
    return { type, bytes }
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
