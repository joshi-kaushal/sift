import { fileTypeFromBuffer } from 'file-type'
import {
  attachmentRequest,
  fileError,
  fileInfo,
  normalizedMime,
  type AttachmentRequest,
} from '@sift/shared'

export type Upload = AttachmentRequest & {
  method: 'sendImage' | 'sendVideo' | 'sendFile'
  file: { filename: string; mimetype: string; data: string }
}

export async function prepareUpload(input: unknown, file: Blob): Promise<Upload | undefined> {
  const parsed = attachmentRequest.safeParse(input)
  if (!parsed.success) return
  const { name } = parsed.data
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
