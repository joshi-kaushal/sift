import { z } from 'zod'
import { extensionFor, fileInfo, fileLimit, normalizedMime, personalId } from '@sift/shared'
import type { gateway } from './device.js'
import { privateBytes, type PhotoLoader } from './photo.js'
import { validBytes } from './upload.js'

const details = z.object({
  fileLength: z.number().int().positive().max(fileLimit),
  fileSHA256: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
  mimetype: z.string(),
  fileName: z.string().nullish(),
  viewOnce: z.literal(false).optional(),
})
const envelope = z.object({
  id: z.string().max(256),
  fromMe: z.boolean(),
  hasMedia: z.literal(true),
  isGroupStatus: z.literal(false).nullish(),
  media: z.object({
    mimetype: z.string(),
    filename: z.string().nullish(),
    url: z.string().nullish(),
  }),
  _data: z.object({
    Info: z.object({ ID: z.string().regex(/^[A-Za-z0-9-]{1,128}$/) }),
    IsViewOnce: z.literal(false),
    IsViewOnceV2: z.literal(false).optional(),
    IsViewOnceV2Extension: z.literal(false).optional(),
    Message: z.object({
      audioMessage: details
        .extend({ PTT: z.boolean().optional(), ptt: z.boolean().optional() })
        .optional(),
      videoMessage: details.optional(),
      documentMessage: details.optional(),
      documentWithCaptionMessage: z
        .object({
          viewOnce: z.literal(false).optional(),
          message: z.object({ documentMessage: details }),
        })
        .optional(),
    }),
  }),
})
function identify(raw: unknown) {
  const parsed = envelope.safeParse(raw)
  if (!parsed.success) return
  const { id, fromMe, media, _data } = parsed.data
  const [direction, peer, token, ...extra] = id.split('_')
  if (
    direction !== String(fromMe) ||
    !personalId.safeParse(peer).success ||
    token !== _data.Info.ID ||
    extra.length
  )
    return
  const { audioMessage, videoMessage, documentMessage } = _data.Message
  // GOWS also uses this wrapper for sent files with an empty caption.
  const part =
    audioMessage ??
    videoMessage ??
    documentMessage ??
    _data.Message.documentWithCaptionMessage?.message.documentMessage
  if (!part) return
  const mime = normalizedMime(part.mimetype)
  const ext = extensionFor(mime)
  if (!ext || mime.startsWith('image/') || mime !== normalizedMime(media.mimetype)) return
  const voice = mime === 'audio/ogg' && !!(audioMessage?.PTT || audioMessage?.ptt)
  const name = voice ? 'Voice note.ogg' : part.fileName || media.filename || 'Attachment.' + ext
  if (fileInfo(name)?.mime !== mime) return
  return {
    id,
    token,
    name,
    mime,
    ext,
    voice,
    size: part.fileLength,
    hash: part.fileSHA256,
    url: media.url,
  }
}

export function download(call: ReturnType<typeof gateway>, chatId: string, raw: unknown) {
  const info = identify(raw)
  if (!info || !personalId.safeParse(chatId).success) return
  const { id, token, name, mime, size, hash, ext } = info
  const load: PhotoLoader = async (allowed) => {
    const path =
      'default/chats/' +
      encodeURIComponent(chatId) +
      '/messages/' +
      encodeURIComponent(id) +
      '?downloadMedia=true'
    const current = identify(await (await call(path)).json())
    if (
      !allowed() ||
      current?.id !== id ||
      current.voice !== info.voice ||
      current.mime !== mime ||
      current.size !== size ||
      current.hash !== hash
    )
      return
    const base = 'files/default/' + token + '.'
    // WAHA's mime-types lookup uses .oga for audio/ogg; codecs=opus.
    const suffix = (
      info.voice ? ['oga', 'ogg'] : [ext, name.split('.').at(-1)!.toLowerCase()]
    ).find((s) => current.url === 'http://localhost:3000/api/' + base + s)
    if (!suffix) return
    const bytes = await privateBytes(call, base + suffix, mime, size, hash, allowed)
    if (bytes && allowed() && (await validBytes(mime, bytes))) return { type: mime, bytes, name }
  }
  return { load, file: { name, mime, size } }
}
