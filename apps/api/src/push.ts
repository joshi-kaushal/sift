import { ECDH } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { generateVAPIDKeys, sendNotification, type VapidKeys } from 'web-push'
import type { Chat, NotificationRequest, NotificationSettings } from '@sift/shared'
import type { Device, Inbox, Live } from '@sift/whatsapp-adapter'

type Subscription = NonNullable<NotificationRequest['subscription']>
export type PushProvider = {
  publicKey: string
  send: (subscription: Subscription, payload: string) => Promise<unknown>
}

// Do not accept arbitrary destinations for a server-side HTTPS request.
export function validSubscription({ endpoint, keys }: Subscription) {
  try {
    const url = new URL(endpoint)
    const host = url.hostname
    if (
      url.protocol !== 'https:' ||
      url.port ||
      url.username ||
      url.password ||
      url.hash ||
      url.href !== endpoint ||
      url.pathname === '/' ||
      !(
        host === 'fcm.googleapis.com' ||
        host === 'updates.push.services.mozilla.com' ||
        host === 'web.push.apple.com' ||
        host.endsWith('.notify.windows.com')
      )
    )
      return false
    const point = Buffer.from(keys.p256dh, 'base64url')
    return (
      point.length === 65 &&
      ECDH.convertKey(point, 'prime256v1').length === 65 &&
      Buffer.from(keys.auth, 'base64url').length === 16
    )
  } catch {
    return false
  }
}

export function pushProvider(subject: string | undefined, path: string): PushProvider | undefined {
  if (!subject) return
  const contact = URL.parse(subject)
  if (
    !contact ||
    !['https:', 'mailto:'].includes(contact.protocol) ||
    contact.username ||
    contact.password
  )
    throw Error('Invalid push contact')
  let keys: VapidKeys
  try {
    const [publicKey, privateKey] = readFileSync(path, 'utf8').split('\n')
    if (!/^[\w-]{87}$/.test(publicKey) || !/^[\w-]{43}$/.test(privateKey))
      throw Error('Invalid signing keys')
    keys = { publicKey, privateKey }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
      throw Error('Cannot read push signing keys')
    keys = generateVAPIDKeys()
    writeFileSync(path, keys.publicKey + '\n' + keys.privateKey, { flag: 'wx', mode: 0o600 })
  }
  return {
    publicKey: keys.publicKey,
    send: (subscription, payload) =>
      sendNotification(subscription, payload, {
        TTL: 60,
        urgency: 'normal',
        timeout: 10000,
        contentEncoding: 'aes128gcm',
        vapidDetails: { subject, ...keys },
      }),
  }
}

const off = { personal: false, group: false, preview: false }
type Target = {
  subscription: Subscription
  settings: NotificationSettings
  account: number
  failed: boolean
}
function excerpt(input: string, limit: number) {
  return Array.from(input.replace(/[\s\u202a-\u202e\u2066-\u2069]+/gu, ' ').trim())
    .slice(0, limit)
    .join('')
}
function notice(chat: Chat, preview: boolean) {
  const title = chat.kind === 'group' ? 'New group message' : 'New personal message'
  const last = chat.last!
  return JSON.stringify({
    kind: chat.kind,
    title: preview ? excerpt(chat.name, 60) : 'Sift',
    body: preview ? (last.type === 'text' ? excerpt(last.text, 120) : 'Attachment') : title,
  })
}

// One extra private event connection serves all opted-in browser sessions, even if
// there are no open windows. It stops when the last grant expires or is revoked.
export function createPush(
  provider: PushProvider,
  device: Device,
  inbox: Inbox,
  live: Live,
  valid: (id: string) => boolean,
  browsing: (id: string) => boolean,
  clock = Date.now,
) {
  const targets = new Map<string, Target>()
  const pending = new Map<string, string>()
  const seen = new Set<string>()
  let stop: (() => void) | undefined
  let reconnect: NodeJS.Timeout | undefined
  let batch: NodeJS.Timeout | undefined
  let expiry: NodeJS.Timeout | undefined
  let generation = 0
  function prune() {
    for (const [id, target] of targets)
      if (!valid(id) || target.account !== live.preferences.accountRevision) targets.delete(id)
    if (targets.size) return
    generation++
    clearInterval(expiry)
    clearTimeout(reconnect)
    clearTimeout(batch)
    expiry = reconnect = batch = undefined
    pending.clear()
    seen.clear()
    const disconnect = stop
    stop = undefined
    disconnect?.()
  }
  async function deliver(id: string, target: Target, chat: Chat) {
    try {
      await provider.send(target.subscription, notice(chat, target.settings.preview))
      target.failed = false
    } catch (error) {
      target.failed = true
      const status = (error as { statusCode?: number })?.statusCode
      if ((status === 404 || status === 410) && targets.get(id) === target) {
        targets.delete(id)
        prune()
      }
    }
  }
  async function flush() {
    const captured = new Map(pending)
    pending.clear()
    const current = generation
    const recipients = new Map(targets)
    if (![...recipients.keys()].some((id) => valid(id) && !browsing(id))) return
    if ((await device.status()) !== 'connected') return
    const page = await inbox.overview(0, 'All')
    prune()
    if (current !== generation || !live.preferences.reliable) return
    const notified = new Set<string>()
    for (const chat of page.chats) {
      const last = chat.last
      if (!last || last.from !== 'them' || live.deleted(last.id) || notified.has(last.id)) continue
      const peer = captured.get(last.id)
      if (!peer || live.preferences.quiet(peer) || live.preferences.quiet(chat.id)) continue
      live.overview(chat)
      if (!chat.last?.newInSift || chat.last.deleted) continue
      notified.add(last.id)
      for (const [id, target] of recipients) {
        if (targets.get(id) !== target || !target.settings[chat.kind] || browsing(id)) continue
        void deliver(id, target, chat)
      }
    }
  }
  function arrival(id: string, peer: string, seconds: number) {
    const age = clock() - seconds * 1000
    if (!targets.size || age < -10000 || age > 60000 || seen.has(id)) return
    seen.add(id)
    if (seen.size > 2048) seen.delete(seen.values().next().value!)
    pending.set(id, peer)
    if (pending.size > 128) pending.delete(pending.keys().next().value!)
    if (!batch)
      batch = setTimeout(() => {
        batch = undefined
        void flush().catch(() => {
          /* Drop uncertain events without retrying a delivery. */
        })
      }, 650)
  }
  function listen() {
    reconnect = undefined
    prune()
    if (!targets.size || stop) return
    const current = generation
    stop = live.subscribe(
      () => {},
      () => {
        if (current !== generation) return
        stop = undefined
        reconnect = setTimeout(listen, 5000)
      },
      true,
      arrival,
    )
  }
  function status(id: string) {
    prune()
    const target = targets.get(id)
    return { ...(target?.settings ?? off), publicKey: provider.publicKey, failed: !!target?.failed }
  }
  return {
    status,
    revoke(id: string) {
      targets.delete(id)
      prune()
    },
    save(id: string, { subscription, ...settings }: NotificationRequest) {
      if (!settings.personal && !settings.group) {
        targets.delete(id)
        return status(id)
      }
      if (
        !subscription ||
        !validSubscription(subscription) ||
        !live.preferences.reliable ||
        !valid(id)
      )
        return
      for (const [key, target] of targets)
        if (target.subscription.endpoint === subscription.endpoint) targets.delete(key)
      if (targets.size >= 16 && !targets.has(id)) return
      targets.set(id, {
        subscription,
        settings,
        account: live.preferences.accountRevision,
        failed: false,
      })
      if (!expiry) expiry = setInterval(prune, 30000)
      if (!reconnect) listen()
      return status(id)
    },
  }
}
