import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { TOTP } from 'otpauth'
import { trustedBrowsers } from './trusted.js'

function hash(passphrase: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(
      passphrase,
      salt,
      64,
      { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key)),
    )
  })
}
export async function ownerRecord(passphrase: string) {
  const salt = randomBytes(16)
  return Buffer.concat([salt, await hash(passphrase, salt)])
}
async function matches(record: Buffer, passphrase: string) {
  return timingSafeEqual(record.subarray(16), await hash(passphrase, record.subarray(0, 16)))
}

async function readOptional(file: string) {
  try {
    return await readFile(file)
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null
    throw error
  }
}

export function fileOwner(file: string, setupDigest: string) {
  if (!/^[a-f0-9]{64}$/.test(setupDigest)) throw Error('Invalid setup configuration')
  async function load() {
    const data = await readOptional(file)
    if (data && data.length !== 80) throw Error('Invalid owner data')
    return data
  }
  return {
    async setup() {
      return (await load()) === null
    },
    async authenticate(passphrase: string, code?: string) {
      const saved = await load()
      if (saved) return matches(saved, passphrase)
      const digest = createHash('sha256')
        .update(code ?? '')
        .digest()
      if (!timingSafeEqual(digest, Buffer.from(setupDigest, 'hex'))) return false
      await writeFile(file, await ownerRecord(passphrase), { flag: 'wx', mode: 0o600 })
      return true
    },
  }
}

// Provision both factors offline. Never offer setup or passphrase-only fallback on the public host.
export function publicOwner(origin: string, record: string, secret: string, counterFile: string) {
  const label = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?'
  if (origin.length > 261 || !new RegExp('^https://(?:' + label + '\\.)+[a-z]{2,63}$').test(origin))
    throw Error('Invalid public HTTPS origin')
  if (!/^[a-f0-9]{160}$/.test(record) || !/^[A-Z2-7]{32}$/.test(secret))
    throw Error('Missing or invalid public sign-in configuration')
  const saved = Buffer.from(record, 'hex')
  const totp = new TOTP({ secret, digits: 6, period: 30 })
  return {
    origin,
    browsers: trustedBrowsers(counterFile + '.browsers', origin, saved, secret),
    async setup() {
      return false
    },
    async authenticate(passphrase: string, otp: string | undefined, now: number) {
      if (!otp || !(await matches(saved, passphrase))) return false
      // The login route serializes verification. Persist before issuing a session, even across restarts.
      const last = await readOptional(counterFile)
      if (last && !/^\d{1,12}$/.test(last.toString())) throw Error('Invalid sign-in state')
      const delta = totp.validate({
        token: otp,
        timestamp: now,
        window: 1,
        afterCounter: last ? Number(last.toString()) : null,
      })
      if (delta === null) return false
      const counter = totp.counter({ timestamp: now }) + delta
      await writeFile(counterFile + '.next', String(counter), { mode: 0o600, flush: true })
      await rename(counterFile + '.next', counterFile)
      return true
    },
  }
}
