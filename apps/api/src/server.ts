import { fileURLToPath } from 'node:url'
import express from 'express'
import {
  createContacts,
  createDevice,
  createInbox,
  createLive,
  mockAdapter,
} from '@sift/whatsapp-adapter'
import { readFileSync } from 'node:fs'
import { createApp } from './app.js'
import { createLinkApp, fileOwner } from './link.js'

const pairing = process.env.SIFT_LINK === 'true'
function linkedApp() {
  const key = process.env.SIFT_GATEWAY_KEY ?? ''
  const live = createLive(key, fetch, '/sift/state/reactions', '/sift/state/organization')
  return createLinkApp(
    createDevice(key, fetch, live.bindAccount),
    fileOwner('/sift/state/owner', process.env.SIFT_SETUP_DIGEST ?? ''),
    Date.now,
    createInbox(key),
    live,
    createContacts(key),
  )
}
const app = pairing ? linkedApp() : createApp(mockAdapter())
const port = Number(process.env.PORT ?? 3100)
const host = process.env.SIFT_CONTAINER === 'true' ? '0.0.0.0' : '127.0.0.1'
const root = new URL('../../web/dist/', import.meta.url)
if (pairing) {
  const html = readFileSync(new URL('index.html', root), 'utf8').replace(
    '<html ',
    '<html data-pairing="true" ',
  )
  app.get(['/', '/index.html'], (_req, res) => {
    res.type('html').send(html)
  })
}
app.use(express.static(fileURLToPath(root)))
app.listen(port, host, () =>
  console.log('Sift ' + (pairing ? 'pairing' : 'mock') + ' listening on port ' + port),
)
