import { describe, it, expect, vi } from 'vitest'
import { createDevice } from '@sift/whatsapp-adapter'
import { createLinkApp, fileOwner } from '../apps/api/src/link.js'
import { publicOwner, ownerRecord } from '../apps/api/src/owner.js'
import { TOTP } from 'otpauth'
import { createHash, randomBytes } from 'node:crypto'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'

const device = () => ({
  status: vi.fn(async () => 'unlinked' as const),
  start: vi.fn(async () => {}),
  qr: vi.fn(async () => new Uint8Array([1, 2, 3])),
  unlink: vi.fn(async () => {}),
})
const owner = { setup: async () => false, authenticate: async () => true }
const headers = { Host: 'localhost:3120', Origin: 'http://localhost:3120', 'X-Sift': 'pairing' }
const passphrase = 'fictional local test passphrase'
it('allows only a signed-in owner to request a temporary web pairing code while waiting for a link', async () => {
  let phase = 'WORKING'
  let now = 0
  let writes = 0
  const phoneNumber = '12025550123'
  const code = randomBytes(4).toString('hex').toUpperCase()
  const gateway = createDevice('fictional', async (url, init) => {
    if (String(url).endsWith('sessions?all=true'))
      return Response.json([{ name: 'default', status: phase, me: null }])
    writes++
    expect(String(url)).toBe('http://sift-gateway:3000/api/default/auth/request-code')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body))).toEqual({ phoneNumber })
    return Response.json({ code: writes === 1 ? code : 'invalid' }, { status: 201 })
  })
  const app = request(createLinkApp(gateway, owner, () => now))
  const input = { phoneNumber, spareAccount: true }
  const path = '/api/link/phone-code'
  await app.post(path).set(headers).send(input).expect(401)
  const login = await app.post('/api/link/login').set(headers).send({ passphrase }).expect(200)
  const auth = { ...headers, Cookie: login.headers['set-cookie'][0].split(';')[0] }
  const send = (data: object) => app.post(path).set(auth).send(data)
  await send({ phoneNumber }).expect(400)
  await send({ ...input, method: 'sms' }).expect(400)
  await send({ ...input, phoneNumber: '000' }).expect(400)
  await send(input).expect(409)
  expect(writes).toBe(0)
  phase = 'SCAN_QR_CODE'
  const response = await send(input).expect('Cache-Control', 'no-store').expect(200)
  expect(response.body.code === code).toBe(true)
  expect(response.text.includes(phoneNumber)).toBe(false)
  await send(input).expect(429)
  expect(writes).toBe(1)
  now += 61000
  await send(input).expect(502)
  expect(writes).toBe(2)
})

describe('owner access', () => {
  it('requires both factors on the exact public host and consumes a code across restarts', async () => {
    const Origin = 'https://sift.example.org'
    const site = { ...headers, Host: 'sift.example.org', Origin }
    const path = join(await mkdtemp(join(tmpdir(), 'sift-auth-')), 'counter')
    const record = (await ownerRecord(passphrase)).toString('hex')
    const generator = new TOTP()
    const secret = generator.secret.base32
    const now = 1800000000000
    const otp = generator.generate({ timestamp: now })
    const start = (time = now) =>
      request(createLinkApp(device(), publicOwner(Origin, record, secret, path), () => time))
    for (const origin of [
      'http://sift.example.org',
      Origin + '/',
      'https://localhost',
      Origin + ':8443',
    ]) {
      expect(() => publicOwner(origin, record, secret, path)).toThrow('Invalid public')
    }
    expect(() => publicOwner(Origin, record, '', path)).toThrow('sign-in configuration')
    const app = start()
    const login = (body: object) => app.post('/api/link/login').set(site).send(body)
    await app.get('/api/link/owner').set(headers).expect(403)
    await app
      .get('/api/link/owner')
      .set(site)
      .expect(200, { setup: false, signedIn: false, totp: true })
    await login({ passphrase, otp }).set('Origin', headers.Origin).expect(403)
    await login({ passphrase, code: 'setup', otp }).expect(403)
    await login({ passphrase }).expect(401)
    await login({ passphrase, otp: generator.generate({ timestamp: now - 90000 }) }).expect(401)
    await login({ passphrase: 'wrong fictional passphrase', otp }).expect(401)
    const result = await login({ passphrase, otp }).expect(200)
    const cookie = result.headers['set-cookie'][0]
    expect(
      cookie.startsWith('__Host-sift=') &&
        cookie.includes('Path=/;') &&
        cookie.includes('HttpOnly; Secure; SameSite=Strict'),
    ).toBe(true)
    await app
      .get('/api/link/session')
      .set({ ...site, Cookie: cookie.split(';')[0] })
      .expect(200)
    await login({ passphrase, otp }).expect(401)
    const restarted = start(now + 30000)
    await restarted.post('/api/link/login').set(site).send({ passphrase, otp }).expect(401)
    await restarted
      .post('/api/link/login')
      .set(site)
      .send({ passphrase, otp: generator.generate({ timestamp: now + 30000 }) })
      .expect(200)
  }, 10000)
  it('defaults to loopback and rejects noncanonical private addresses', async () => {
    const app = request(createLinkApp(device(), owner))
    await app
      .get('/api/link/owner')
      .set(headers)
      .set('Host', 'sift.example.ts.net:8443')
      .expect(403)
    for (const origin of [
      'http://sift.example.ts.net:8443',
      'https://sift.example.ts.net:8443/path',
      'https://sift.example.ts.net.attacker.invalid',
      'https://*.example.ts.net',
      'https://sift.example.ts.net:3120',
      'https://user@sift.example.ts.net',
      'https://127.0.0.1',
      'https://sift.example.ts.net?other',
    ]) {
      expect(() =>
        createLinkApp(
          device(),
          owner,
          Date.now,
          undefined,
          undefined,
          undefined,
          undefined,
          origin,
        ),
      ).toThrow('Invalid Sift private HTTPS origin')
    }
  })
  it('pairs exact hosts with origins, requires local setup and isolates signed-in sessions', async () => {
    const Host = 'sift.example.ts.net:8443'
    const Origin = 'https://' + Host
    const mobile = { ...headers, Host, Origin }
    const d = device()
    let setup = true
    const app = request(
      createLinkApp(
        d,
        { ...owner, setup: async () => setup },
        Date.now,
        undefined,
        undefined,
        undefined,
        undefined,
        Origin,
      ),
    )
    const login = (h: typeof headers) => app.post('/api/link/login').set(h).send({ passphrase })
    const session = (h: typeof headers, Cookie: string) =>
      app.get('/api/link/session').set({ ...h, Cookie })
    await login(mobile).expect(403)
    await app.get('/api/link/owner').set(mobile).expect(403)
    await app.get('/api/link/owner').set(headers).expect(200, { setup: true, signedIn: false })
    setup = false
    await login({ ...mobile, Origin: headers.Origin }).expect(403)
    await login({ ...headers, Origin }).expect(403)
    await login({ ...mobile, Host: 'sift.example.ts.net' }).expect(403)
    await app.get('/api/link/owner').set(mobile).set('Sec-Fetch-Site', 'same-site').expect(403)
    await app
      .get('/api/link/owner')
      .set(mobile)
      .set('Host', 'other.example.ts.net:8443')
      .set('X-Forwarded-Host', Host)
      .expect(403)
    await app.get('/api/link/session').set(mobile).expect(401)
    expect(d.status).not.toHaveBeenCalled()
    const phone = await login(mobile).expect(200)
    const cookie = phone.headers['set-cookie'][0]
    expect(cookie).toMatch(/HttpOnly; Secure; SameSite=Strict/)
    const token = cookie.split(';')[0]
    const local = (await login(headers).expect(200)).headers['set-cookie'][0].split(';')[0]
    await session(headers, token).expect(401)
    await session(mobile, local).expect(401)
    await session(mobile, token).expect(200)
    await app
      .post('/api/link/signout')
      .set({ ...mobile, Cookie: token })
      .send({})
      .expect(200)
    await session(mobile, token).expect(401)
    await session(headers, local).expect(200)
  })
  it('requires the one-time code, persists a salted hash and accepts only the chosen passphrase later', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'sift-unit-'))
    const path = join(dir, 'owner')
    const code = randomBytes(16).toString('hex')
    const store = fileOwner(path, createHash('sha256').update(code).digest('hex'))
    expect(await store.setup()).toBe(true)
    expect(await store.authenticate(passphrase, 'other')).toBe(false)
    expect(await store.authenticate(passphrase, code)).toBe(true)
    expect((await readFile(path)).includes(passphrase)).toBe(false)
    expect(await store.setup()).toBe(false)
    expect(await store.authenticate('wrong passphrase', code)).toBe(false)
    expect(await store.authenticate(passphrase)).toBe(true)
  })
  it('keeps the gateway inaccessible to unsigned, cross-origin and unconfirmed requests', async () => {
    const d = device()
    const app = request(createLinkApp(d, owner))
    await app.get('/api/link/qr').set(headers).expect(401)
    await app.get('/api/link/session').set(headers).expect(401)
    await app.get('/api/chats').set(headers).expect(404)
    await app
      .post('/api/link/login')
      .set({ ...headers, Origin: 'https://example.org' })
      .send({ passphrase })
      .expect(403)
    const login = await app.post('/api/link/login').set(headers).send({ passphrase }).expect(200)
    const cookie = login.headers['set-cookie'][0]
    expect(cookie).toMatch(/HttpOnly; Secure; SameSite=Strict/)
    const auth = { ...headers, Cookie: cookie.split(';')[0] }
    await app.post('/api/link/start').set(auth).send({}).expect(400)
    await app.post('/api/link/start').set(auth).send({ spareAccount: true }).expect(200)
    expect(d.start).toHaveBeenCalledTimes(1)
    await app
      .get('/api/link/qr')
      .set(auth)
      .expect('Cache-Control', 'no-store')
      .expect('Content-Type', /image\/png/)
      .expect(200)
    await app.post('/api/link/unlink').set(auth).send({}).expect(400)
    await app.post('/api/link/signout').set(auth).send({}).expect(200)
    await app.get('/api/link/qr').set(auth).expect(401)
    expect(d.unlink).not.toHaveBeenCalled()
  })
  it('expires unused browser access and limits failed login attempts', async () => {
    let now = 0
    const app = request(
      createLinkApp(
        device(),
        { ...owner, authenticate: async (p: string) => p === passphrase },
        () => now,
      ),
    )
    const login = await app.post('/api/link/login').set(headers).send({ passphrase }).expect(200)
    now = 9 * 3600 * 1000
    await app
      .get('/api/link/session')
      .set({ ...headers, Cookie: login.headers['set-cookie'][0].split(';')[0] })
      .expect(401)
    for (let i = 0; i < 5; i++)
      await app
        .post('/api/link/login')
        .set(headers)
        .send({ passphrase: 'incorrect passphrase' })
        .expect(401)
    await app.post('/api/link/login').set(headers).send({ passphrase }).expect(429)
  })
})

describe('WAHA device contract with synthetic responses', () => {
  it('creates one device only on request, handles a QR and recovers connection state', async () => {
    let phase = 'missing'
    const calls: string[] = []
    const d = createDevice('fictional', async (url, init) => {
      const path = String(url).split('/api/')[1]
      calls.push(init?.method + ' ' + path)
      expect(new Headers(init?.headers).get('X-Api-Key')).toBe('fictional')
      if (path === 'sessions?all=true')
        return Response.json(
          phase === 'missing'
            ? []
            : [{ name: 'default', status: phase, me: { private: 'redact' } }],
        )
      if (path === 'sessions') {
        phase = 'SCAN_QR_CODE'
        return Response.json({})
      }
      if (path.startsWith('default/auth/qr'))
        return new Response(
          new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, ...Array(24).fill(0)]),
          { headers: { 'Content-Type': 'image/png' } },
        )
      return Response.json({})
    })
    expect(await d.status()).toBe('unlinked')
    expect(await d.qr()).toBeNull()
    await d.start()
    expect(await d.status()).toBe('scan')
    expect(await d.qr()).toHaveLength(32)
    phase = 'WORKING'
    await d.start()
    expect(await d.status()).toBe('connected')
    expect(await d.qr()).toBeNull()
    expect(calls.filter((c) => c === 'POST sessions')).toHaveLength(1)
    phase = 'FAILED'
    expect(await d.status()).toBe('failed')
    expect(calls).not.toContain('POST sessions/default/restart')
    await d.start()
    expect(calls.filter((c) => c.includes('restart'))).toEqual(['POST sessions/default/restart'])
    expect(calls).not.toContain('POST sessions/default/logout')
    await d.unlink()
    expect(calls.slice(-2)).toEqual(['POST sessions/default/stop', 'POST sessions/default/logout'])
  })
  it('rejects unknown devices, unexpected payloads and gateway errors', async () => {
    for (const input of [
      [{ name: 'other', status: 'WORKING' }],
      [{ name: 'default', status: 'unknown' }],
      {},
    ]) {
      const d = createDevice('fictional', async () => Response.json(input))
      await expect(d.status()).rejects.toThrow()
    }
    const d = createDevice('fictional', async () => new Response('private data', { status: 500 }))
    const app = request(createLinkApp(d, owner))
    const login = await app.post('/api/link/login').set(headers).send({ passphrase })
    const res = await app
      .get('/api/link/session')
      .set({ ...headers, Cookie: login.headers['set-cookie'][0].split(';')[0] })
      .expect(502)
    expect(res.text).not.toContain('private data')
  })
})
