// Run in the disposable Compose project with no ports, external network or saved sessions.
import { createDevice, createLive } from '@sift/whatsapp-adapter'
import { setTimeout as pause } from 'node:timers/promises'
import { clearTimeout, setTimeout } from 'node:timers'
import process from 'node:process'
import console from 'node:console'

const key = process.env.SIFT_REHEARSAL_KEY
const base = 'http://sift-gateway.railway.internal:3000'
const get = (path, signed = true) =>
  globalThis.fetch(base + path, {
    headers: signed ? { 'X-Api-Key': key } : {},
    redirect: 'error',
    signal: globalThis.AbortSignal.timeout(2000),
  })
let stage = 'configuration'
async function check() {
  if (!key || process.env.SIFT_GATEWAY_NETWORK !== 'railway') return false
  stage = 'private DNS and gateway startup'
  let ready = false
  for (let attempt = 0; attempt < 45; attempt++) {
    const version = await get('/api/server/version').catch(() => undefined)
    if (version?.ok) {
      ready = (await version.json()).engine === 'GOWS'
      break
    }
    await pause(1000)
  }
  if (!ready) return false
  stage = 'unsigned access denial'
  const denied = await get('/api/sessions?all=true', false)
  if (![401, 403].includes(denied.status)) return false
  stage = 'disabled schema'
  if ((await get('/-json')).status !== 404) return false
  stage = 'empty session list'
  if ((await createDevice(key).status()) !== 'unlinked') return false
  stage = 'private WebSocket pong'
  return new Promise((resolve) => {
    function finish(ok) {
      clearTimeout(timeout)
      resolve(ok)
      stop()
    }
    const timeout = setTimeout(() => finish(false), 12000)
    const stop = createLive(key).subscribe(
      (signal) => {
        if (signal === 'ready') finish(true)
      },
      () => {
        clearTimeout(timeout)
        resolve(false)
      },
    )
  })
}

if (await check().catch(() => false)) {
  console.log('Passed private GOWS startup, access checks, unlinked status and WebSocket pong.')
} else {
  console.error('Isolated gateway rehearsal failed during ' + stage)
  process.exitCode = 1
}
