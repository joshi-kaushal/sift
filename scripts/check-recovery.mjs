// Run only inside the disposable app container described in docs/SECURITY.md.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import console from 'node:console'
import { createHash, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { readdir, readFile, rename, statfs, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { networkInterfaces } from 'node:os'
import process from 'node:process'
import { Secret, TOTP } from 'otpauth'
import { ownerRecord } from './apps/api/dist/owner.js'

const state = '/sift/state'
assert(process.getuid?.() === 1000, 'Expected the unprivileged app user')
assert(
  Object.keys(networkInterfaces()).every((name) => name === 'lo'),
  'Disable networking',
)
assert((await statfs(state)).type === 0x01021994, 'Expected a disposable Linux tmpfs')
assert((await readdir(state)).length === 0, 'Expected empty app state')

const local = 'http://localhost:3120'
const phone = 'https://sift.example.ts.net'
const code = randomBytes(16).toString('hex')
const passphrase = randomBytes(24).toString('hex')
const env = {
  SIFT_LINK: 'true',
  SIFT_SETUP_DIGEST: createHash('sha256').update(code).digest('hex'),
  SIFT_GATEWAY_KEY: randomBytes(32).toString('hex'),
  SIFT_PRIVATE_ORIGIN: phone,
  SIFT_PUSH_CONTACT: 'https://example.invalid/contact',
}

// Use loopback for all traffic. Simulate the Host and Origin passed by a private proxy.
async function call(path, origin, status, { body, cookie = '' } = {}) {
  const req = request({
    hostname: '127.0.0.1',
    port: 3100,
    path: path === 'health' ? '/api/health' : '/api/link/' + path,
    method: body ? 'POST' : 'GET',
    agent: false,
    headers: {
      Host: origin.split('://')[1],
      Origin: origin,
      'X-Sift': 'pairing',
      'Content-Type': 'application/json',
      Cookie: cookie,
    },
  })
  const response = once(req, 'response')
  req.end(JSON.stringify(body))
  const [res] = await response
  let data = ''
  for await (const chunk of res) data += chunk
  assert.equal(res.statusCode, status, path + ' returned an unexpected status')
  return {
    cookie: res.headers['set-cookie']?.[0].split(';')[0],
    data: status === 200 ? JSON.parse(data) : undefined,
  }
}

async function run(check) {
  const server = spawn(process.execPath, ['apps/api/dist/server.js'], {
    env,
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  const exit = once(server, 'exit')
  try {
    const [start] = await Promise.race([once(server.stdout, 'data'), exit])
    assert(String(start).includes('Sift pairing listening'), 'Linked server failed to start')
    await check()
  } finally {
    server.kill()
    await exit
  }
}

let session
let publicKey
async function verifyLogin() {
  if (session) await call('notifications', phone, 401, { cookie: session })
  const login = await call('login', phone, 200, { body: { passphrase } })
  session = login.cookie
  const { data } = await call('notifications', phone, 200, { cookie: session })
  assert(data.publicKey && !data.personal && !data.group && !data.preview)
  publicKey ??= data.publicKey
  assert(data.publicKey === publicKey, 'Push identity changed')
}

await run(async () => {
  const body = { code, passphrase }
  await call('login', phone, 403, { body })
  await call('login', local, 200, { body })
  await verifyLogin()
})

// Snapshot only synthetic credentials after stopping the writer.
const files = [state + '/owner', state + '/push-keys']
const snapshot = await Promise.all(files.map((file) => readFile(file)))
await run(verifyLogin)
for (const [i, file] of files.entries()) {
  await rename(file, file + '.previous')
  await writeFile(file, snapshot[i], { flag: 'wx', mode: 0o600 })
}
await run(verifyLogin)
const origin = 'https://sift-test.up.railway.app'
const totp = new TOTP({ secret: new Secret({ size: 20 }) })
delete env.SIFT_SETUP_DIGEST
delete env.SIFT_PRIVATE_ORIGIN
env.RAILWAY_PUBLIC_DOMAIN = 'sift-test.up.railway.app'
env.RAILWAY_SERVICE_ID = 'fixture'
env.RAILWAY_VOLUME_MOUNT_PATH = state
env.SIFT_CONTAINER = 'true'
env.SIFT_GATEWAY_NETWORK = 'railway'
env.SIFT_OWNER_RECORD = (await ownerRecord(passphrase)).toString('hex')
env.SIFT_TOTP_SECRET = totp.secret.base32
let otp
await run(async () => {
  await call('owner', local, 403)
  await call('owner', 'https://other.up.railway.app', 403)
  await call('owner', 'https://healthcheck.railway.app', 403)
  const health = await call('health', 'https://healthcheck.railway.app', 200)
  assert(health.data.mode === 'pairing')
  const { data } = await call('owner', origin, 200)
  assert(data.totp && !data.setup && !data.signedIn)
  await call('login', origin, 401, { body: { passphrase } })
  otp = totp.generate()
  const { cookie } = await call('login', origin, 200, { body: { passphrase, otp } })
  await call('notifications', origin, 200, { cookie })
})
await run(async () => {
  await call('login', origin, 401, { body: { passphrase, otp } })
})
console.log(
  'Passed isolated setup, restart, owner + push key restore and public two-factor sign-in.',
)
