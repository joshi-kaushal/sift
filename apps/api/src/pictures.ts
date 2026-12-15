// Only accept gateway-supplied WhatsApp profile thumbnails. Never forward Sift or WAHA credentials.
const max = 1024 * 1024
export function pictureUrl(raw?: string | null) {
  if (!raw || raw.length > 4096) return
  try {
    const url = new URL(raw)
    if (url.origin === 'https://pps.whatsapp.net' && !url.username && !url.password) return url.href
  } catch {
    /* Fall back to initials. */
  }
}
export async function thumbnail(raw: string, transport: typeof fetch = fetch) {
  const url = pictureUrl(raw)
  if (!url) return
  const response = await transport(url, {
    redirect: 'error',
    credentials: 'omit',
    signal: AbortSignal.timeout(6000),
  })
  const type = response.headers.get('content-type')?.split(';')[0].trim()
  const reader = response.body?.getReader()
  if (!reader) return
  try {
    if (
      !response.ok ||
      (type !== 'image/jpeg' && type !== 'image/png' && type !== 'image/webp') ||
      Number(response.headers.get('content-length')) > max
    )
      return
    const chunks: Uint8Array[] = []
    let size = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > max) return
      chunks.push(value)
    }
    const bytes = Buffer.concat(chunks)
    if (bytes.length < 12) return
    if (type === 'image/jpeg' && bytes.readUIntBE(0, 3) !== 0xffd8ff) return
    if (type === 'image/png' && bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return
    if (
      type === 'image/webp' &&
      (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP')
    )
      return
    return { type, bytes }
  } finally {
    await reader.cancel()
  }
}
