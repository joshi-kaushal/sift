import { randomUUID } from 'node:crypto'
import { chmodSync, chownSync, lstatSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'

const state = '/sift/state'

// Use Railway's service metadata, never a hostname supplied by a browser.
export function railwayOrigin(env: NodeJS.ProcessEnv) {
  if (env.RAILWAY_SERVICE_ID === undefined) return env.SIFT_PUBLIC_ORIGIN
  if (
    env.SIFT_LINK !== 'true' ||
    env.SIFT_CONTAINER !== 'true' ||
    env.SIFT_GATEWAY_NETWORK !== 'railway' ||
    !/^[a-f0-9]{64}$/.test(env.SIFT_GATEWAY_KEY ?? '')
  )
    throw Error('Railway requires the linked app and a private gateway')
  if (env.RAILWAY_VOLUME_MOUNT_PATH !== state) throw Error('Mount the Sift volume at /sift/state')
  // Explicit custom origins still pass through the public owner HTTPS validator.
  if (env.SIFT_PUBLIC_ORIGIN !== undefined) return env.SIFT_PUBLIC_ORIGIN
  const domain = env.RAILWAY_PUBLIC_DOMAIN
  if (!domain || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.up\.railway\.app$/.test(domain))
    throw Error('Generate a Railway domain or configure an explicit public HTTPS origin')
  return 'https://' + domain
}

export function prepareRailwayVolume() {
  // Only touch the mount root. Never recursively change permissions on existing data.
  const mounts = readFileSync('/proc/self/mountinfo', 'utf8').split('\n')
  if (!mounts.some((line) => line.split(' ')[4] === state) || !lstatSync(state).isDirectory())
    throw Error('Railway state volume is not mounted')
  const uid = 1000 // node user in the pinned application image
  if (process.getuid?.() === 0) {
    chownSync(state, uid, uid)
    process.setgroups!([])
    process.setgid!(uid)
    process.setuid!(uid)
  }
  if (process.getuid?.() !== uid || process.getgid?.() !== uid)
    throw Error('Sift must run as the node user')
  chmodSync(state, 0o700)
  const probe = state + '/.write-check-' + randomUUID()
  writeFileSync(probe, 'ready', { flag: 'wx', mode: 0o600, flush: true })
  unlinkSync(probe)
}
