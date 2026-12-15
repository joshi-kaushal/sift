import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { URL } from 'node:url'
import console from 'node:console'
import { createHash, randomBytes } from 'node:crypto'
const directory = new URL('../.local/pairing/', import.meta.url)
mkdirSync(directory, { recursive: true, mode: 0o700 })
const env = new URL('link.env', directory)
if (existsSync(env)) throw Error('Pairing is already configured. Existing secrets were left alone.')
const code = randomBytes(16).toString('base64url')
const digest = createHash('sha256').update(code).digest('hex')
const key = randomBytes(32).toString('hex')
const options = { flag: 'wx', mode: 0o600 }
writeFileSync(new URL('setup-code.txt', directory), code + '\n', options)
writeFileSync(env, 'SIFT_SETUP_DIGEST=' + digest + '\nSIFT_GATEWAY_KEY=' + key + '\n', options)
console.log(
  'Use the private code in .local/pairing/setup-code.txt once to set your Sift passphrase.',
)
