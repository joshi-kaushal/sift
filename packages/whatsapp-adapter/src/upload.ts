import { fileTypeFromBuffer } from 'file-type'
import {
  attachmentRequest,
  fileError,
  fileInfo,
  normalizedMime,
  voiceFormats,
  voiceLimit,
  type AttachmentRequest,
} from '@sift/shared'

export type Upload = AttachmentRequest & {
  method: 'sendImage' | 'sendVideo' | 'sendFile' | 'sendVoice'
  file: { filename: string; mimetype: string; data: string }
}

export async function prepareUpload(input: unknown, file: Blob): Promise<Upload | undefined> {
  const parsed = attachmentRequest.safeParse(input)
  if (!parsed.success) return
  const { name } = parsed.data
  if (parsed.data.voice) {
    const format = voiceFormats.find((entry) => entry.name === name)
    if (
      !format ||
      parsed.data.caption ||
      !file.size ||
      file.size > voiceLimit ||
      normalizedMime(file.type) !== format.mime
    )
      return
    const bytes = Buffer.from(await file.arrayBuffer())
    if (!(await recordedAudio(format.mime, bytes))) return
    return {
      ...parsed.data,
      method: 'sendVoice',
      file: { filename: name, mimetype: format.mime, data: bytes.toString('base64') },
    }
  }
  const info = fileInfo(name)
  if (!info || fileError({ name, size: file.size, type: file.type })) return
  const bytes = Buffer.from(await file.arrayBuffer())
  if (!(await validBytes(info.mime, bytes))) return
  return {
    ...parsed.data,
    method: info.method,
    file: { filename: name, mimetype: info.mime, data: bytes.toString('base64') },
  }
}

// Container signatures alone can't distinguish an audio recording from a video.
async function recordedAudio(mime: string, bytes: Buffer) {
  const type = await fileTypeFromBuffer(bytes).catch(() => undefined)
  if (!type) return false
  if (mime === 'audio/mp4')
    return (
      ['audio/mp4', 'video/mp4', 'audio/x-m4a'].includes(type.mime) &&
      bytes.includes('soun') &&
      !bytes.includes('vide')
    )
  const container = mime === 'audio/webm' ? type.ext === 'webm' : type.ext === 'opus'
  return (
    container &&
    bytes.subarray(0, 4096).includes('OpusHead') &&
    !bytes.includes('V_VP8') &&
    !bytes.includes('V_VP9') &&
    !bytes.includes('V_AV1')
  )
}
export async function validBytes(mime: string, bytes: Buffer) {
  try {
    const detected = await fileTypeFromBuffer(bytes)
    if (mime.startsWith('text/')) {
      if (detected || bytes.includes(0)) return
      new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    } else if (!detected || normalizedMime(detected.mime) !== mime) return
    return true
  } catch {
    return false
  }
}
