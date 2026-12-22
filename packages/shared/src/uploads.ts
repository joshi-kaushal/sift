export const fileLimit = 16 * 1024 * 1024
export const voiceLimit = 8 * 1024 * 1024
export const voiceFormats = [
  { name: 'voice.webm', mime: 'audio/webm', recorder: 'audio/webm;codecs=opus' },
  { name: 'voice.ogg', mime: 'audio/ogg', recorder: 'audio/ogg;codecs=opus' },
  { name: 'voice.m4a', mime: 'audio/mp4', recorder: 'audio/mp4' },
] as const
export const captionLimit = 1024
const office = 'application/vnd.openxmlformats-officedocument.'
const types = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  m4a: 'audio/mp4',
  flac: 'audio/flac',
  pdf: 'application/pdf',
  txt: 'text/plain',
  csv: 'text/csv',
  docx: office + 'wordprocessingml.document',
  xlsx: office + 'spreadsheetml.sheet',
  pptx: office + 'presentationml.presentation',
} as const
export const acceptFiles = Object.keys(types)
  .map((ext) => '.' + ext)
  .join(',')
export function normalizedMime(value: string) {
  const mime = value.split(';')[0].trim().toLowerCase()
  switch (mime) {
    case 'audio/x-m4a':
      return 'audio/mp4'
    case 'audio/wave':
    case 'audio/x-wav':
      return 'audio/wav'
    case 'audio/mp3':
      return 'audio/mpeg'
    case 'audio/x-flac':
      return 'audio/flac'
    case 'audio/opus':
      return 'audio/ogg'
    case 'image/jpg':
      return 'image/jpeg'
    default:
      return mime
  }
}
export function fileInfo(name: string) {
  if (
    !name.trim() ||
    name.length > 180 ||
    name !== name.trim() ||
    /[\\/:*?"<>|\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name)
  )
    return
  const dot = name.lastIndexOf('.')
  const ext = name.slice(dot + 1).toLowerCase()
  if (dot < 1 || !Object.hasOwn(types, ext)) return
  const mime = types[ext as keyof typeof types]
  const kind = mime.startsWith('image/')
    ? 'Photo'
    : mime.startsWith('video/')
      ? 'Video'
      : mime.startsWith('audio/')
        ? 'Audio'
        : 'Document'
  const method = kind === 'Photo' ? 'sendImage' : mime === 'video/mp4' ? 'sendVideo' : 'sendFile'
  return { mime, kind, method, max: kind === 'Photo' ? fileLimit / 2 : fileLimit } as const
}
export function fileError(file: { name: string; type: string; size: number }) {
  const info = fileInfo(file.name)
  if (!info) return 'Choose a supported file with a simple filename.'
  if (!file.size) return 'This file is empty.'
  if (file.size > info.max)
    return info.kind === 'Photo' ? 'Choose a photo up to 8 MiB.' : 'Choose a file up to 16 MiB.'
  const mime = normalizedMime(file.type)
  if (
    mime &&
    mime !== 'application/octet-stream' &&
    mime !== info.mime &&
    !(info.mime === 'text/csv' && ['application/vnd.ms-excel', 'text/plain'].includes(mime)) &&
    !(info.mime === 'audio/ogg' && mime === 'application/ogg')
  )
    return 'The file type doesn’t match its name.'
}
export function attachmentLabel(name: string, caption: string) {
  const kind = fileInfo(name)?.kind ?? 'Attachment'
  return kind + (kind === 'Photo' ? '' : ' · ' + name) + (caption ? ' · ' + caption : '')
}

export function extensionFor(mime: string) {
  return Object.entries(types).find(([, type]) => type === mime)?.[0]
}
