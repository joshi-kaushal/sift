import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'

// Keep the original reaction snapshot format. Each use has a separate derived key.
export function writeSnapshot(path: string, key: Buffer, value: unknown) {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  const body = cipher.update(JSON.stringify(value))
  const data = Buffer.concat([nonce, body, cipher.final(), cipher.getAuthTag()])
  writeFileSync(path + '.tmp', data, { mode: 0o600, flush: true })
  renameSync(path + '.tmp', path)
}

export function readSnapshot(path: string, key: Buffer): unknown {
  if (statSync(path).size > 4 * 1024 * 1024) throw Error()
  const bytes = readFileSync(path)
  const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12))
  decipher.setAuthTag(bytes.subarray(-16))
  const plain = Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()])
  return JSON.parse(plain.toString())
}
