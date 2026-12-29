import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import express from 'express'
import { createContacts, createDevice, createInbox, createLive } from '@sift/whatsapp-adapter'
import { readFileSync } from 'node:fs'
import { createLinkApp } from './link.js'
import { fileOwner, publicOwner } from './owner.js'
import { pushProvider } from './push.js'
import { prepareRailwayVolume, railwayOrigin } from './railway.js'
import { renderOrigin } from './render.js'

const onRailway = process.env.RAILWAY_SERVICE_ID !== undefined
const onRender = process.env.RENDER === 'true' || process.env.SIFT_GATEWAY_NETWORK === 'render'
if (onRailway && onRender) throw Error('Invalid public server configuration')
const origin = onRender ? renderOrigin(process.env) : railwayOrigin(process.env)
if (process.env.SIFT_LINK !== 'true') {
  throw Error(
    'Sift requires SIFT_LINK=true. For the interactive fictional demo, run npm run site:dev and open http://127.0.0.1:4174/demo/.',
  )
}
const hosted =
  origin !== undefined ||
  process.env.SIFT_OWNER_RECORD !== undefined ||
  process.env.SIFT_TOTP_SECRET !== undefined ||
  process.env.SIFT_GATEWAY_NETWORK === 'railway' ||
  onRender
if (hosted && (process.env.SIFT_PRIVATE_ORIGIN || process.env.SIFT_SETUP_DIGEST))
  throw Error('Invalid public server configuration')
if (onRailway || process.env.RENDER === 'true') prepareRailwayVolume()
const root = new URL('../../web/dist/', import.meta.url)
function linkedApp() {
  const key = process.env.SIFT_GATEWAY_KEY ?? ''
  const live = createLive(key, fetch, '/sift/state/reactions', '/sift/state/organization')
  // Vite embeds content-hashed asset names in the public entry page.
  const entry = readFileSync(new URL('index.html', root), 'utf8')
  const build = createHash('sha256').update(entry).digest('hex').slice(0, 16)
  const app = createLinkApp(
    createDevice(key, fetch, live.bindAccount),
    hosted
      ? publicOwner(
          origin ?? '',
          process.env.SIFT_OWNER_RECORD ?? '',
          process.env.SIFT_TOTP_SECRET ?? '',
          '/sift/state/otp-counter',
        )
      : fileOwner('/sift/state/owner', process.env.SIFT_SETUP_DIGEST ?? ''),
    Date.now,
    createInbox(key),
    live,
    createContacts(key),
    build,
    process.env.SIFT_PRIVATE_ORIGIN,
    pushProvider(process.env.SIFT_PUSH_CONTACT, '/sift/state/push-keys'),
  )
  const html = entry.replace('<html ', `<html data-pairing="true" data-build="${build}" `)
  app.get(['/', '/index.html'], (_req, res) => {
    res.type('html').send(html)
  })
  return app
}
const app = linkedApp()
const port = Number(process.env.PORT ?? 3100)
const host = process.env.SIFT_CONTAINER === 'true' ? '0.0.0.0' : '127.0.0.1'
app.use(express.static(fileURLToPath(root)))
app.listen(port, host, () => console.log('Sift pairing listening on port ' + port))
