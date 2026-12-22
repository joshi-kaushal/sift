// Run locally after npm run build:core. Never run in a build, deploy hook or shared shell.
import { randomBytes } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { URL } from 'node:url'
import console from 'node:console'
import { Secret } from 'otpauth'
import { ownerRecord } from '../apps/api/dist/owner.js'

const root = new URL('../.local/', import.meta.url)
const output = new URL('railway/', root)
await mkdir(root, { recursive: true, mode: 0o700 })
// A second run must never replace a deployed identity.
await mkdir(output, { mode: 0o700 })
const passphrase = randomBytes(24).toString('base64url')
const seed = new Secret({ size: 20 }).base32
const record = (await ownerRecord(passphrase)).toString('hex')
const key = randomBytes(32).toString('hex')
const options = { mode: 0o600, flag: 'wx' }
await writeFile(new URL('passphrase.txt', output), passphrase + '\n', options)
await writeFile(
  new URL('app.env', output),
  [
    'SIFT_LINK=true',
    'SIFT_CONTAINER=true',
    'SIFT_GATEWAY_NETWORK=railway',
    'SIFT_OWNER_RECORD=' + record,
    'SIFT_TOTP_SECRET=' + seed,
    'SIFT_GATEWAY_KEY=' + key,
    '',
  ].join('\n'),
  options,
)
console.log('Private files created in .local/railway. Follow docs/SECURITY.md before deployment.')
