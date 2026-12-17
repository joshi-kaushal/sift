import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import { personalId } from '@sift/shared'
import { groupKey } from './groups.js'

const limit = 4096
const lifetime = 30 * 86400000
const emoji = new Intl.Segmenter('en', { granularity: 'grapheme' })
const personal = /^(true|false)_([0-9]{1,32}@(lid|c\.us|s\.whatsapp\.net))_([A-Za-z0-9-]+)$/
export function personalKey(id: string) {
  const parts = personal.exec(id)
  if (parts) return { mine: parts[1] === 'true', peer: parts[2], token: parts[4] }
}
const entry = z
  .strictObject({
    target: z.string().max(300),
    actor: personalId.optional(),
    own: z.boolean(),
    text: z
      .string()
      .max(32)
      .refine(
        (text) =>
          text === '' ||
          (/[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3]/u.test(text) &&
            [...emoji.segment(text)].length === 1),
      ),
    timestamp: z.number().int().positive().max(9999999999),
    eventId: z.string().min(1).max(256),
    observed: z.number().int().nonnegative(),
  })
  .refine((item) =>
    personal.test(item.target)
      ? !item.actor
      : !!groupKey(item.target, item.target.split('_')[1]) && item.own === !item.actor,
  )
type Entry = z.infer<typeof entry>
type Change = Pick<Entry, 'text' | 'timestamp' | 'eventId' | 'actor'>
const index = (target: string, own: boolean, actor?: string) =>
  (own ? 'me:' : (actor ?? 'them') + ':') + target

// One encrypted snapshot for the linked account. Only the linked server supplies
// a path. In-memory adapters, including the standard test suite, need no volume.
export function reactionCache(secret = '', path?: string) {
  const entries = new Map<string, Entry>()
  let account: string | undefined
  let key: Buffer | undefined
  function save() {
    if (!path || !key) return
    try {
      const nonce = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', key, nonce)
      const body = cipher.update(JSON.stringify([...entries.values()]))
      const data = Buffer.concat([nonce, body, cipher.final(), cipher.getAuthTag()])
      writeFileSync(path + '.tmp', data, { mode: 0o600, flush: true })
      renameSync(path + '.tmp', path)
    } catch {
      // A cache failure must never turn a confirmed WhatsApp write into a retry.
      console.warn('Reaction cache write failed')
      discard()
    }
  }
  function discard() {
    if (!path) return
    try {
      rmSync(path, { force: true })
      rmSync(path + '.tmp', { force: true })
    } catch {
      console.warn('Reaction cache cleanup failed')
    }
  }
  function prune() {
    const cutoff = Date.now() - lifetime
    for (const [id, item] of entries) {
      if (item.observed > cutoff && entries.size <= limit) break
      entries.delete(id)
    }
  }
  function reset() {
    entries.clear()
    key = account = undefined
    discard()
  }
  function bind(id: string | null) {
    if (!path) return
    if (!id) return reset()
    if (id !== account) {
      entries.clear()
      account = personalId.parse(id)
      key = Buffer.from(hkdfSync('sha256', secret, account, 'sift/reactions/v1', 32))
      if (!existsSync(path)) return
      try {
        if (statSync(path).size > 4 * 1024 * 1024) throw Error()
        const bytes = readFileSync(path)
        const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12))
        decipher.setAuthTag(bytes.subarray(-16))
        const plain = Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()])
        const restored = entry.array().max(limit).parse(JSON.parse(plain.toString()))
        for (const item of restored) entries.set(index(item.target, item.own, item.actor), item)
      } catch {
        // Corrupt, rotated secret or different account. Never return a partial result.
        discard()
      }
    }
    const count = entries.size
    prune()
    if (count !== entries.size) save()
  }
  function get(target: string, own: boolean, actor?: string) {
    const found = entries.get(index(target, own, actor))
    if (found && found.observed > Date.now() - lifetime) return found
  }
  function update(target: string, own: boolean, change: Change, peer?: string) {
    if (path && !key) return
    const parsed = entry.safeParse({ target, own, ...change, observed: Date.now() })
    if (!parsed.success) return
    const item = parsed.data
    const old = get(target, own, item.actor)
    if (old && (old.timestamp > item.timestamp || old.eventId === item.eventId)) return
    const put = (value: Entry) => {
      const id = index(value.target, own, value.actor)
      entries.delete(id)
      entries.set(id, value)
    }
    put(item)
    const source = personalKey(target)
    // A successful PUT used a message previously listed in this verified chat.
    // Remember both addresses even before the gateway sends a socket echo.
    if (source && peer && peer !== source.peer && personalId.safeParse(peer).success) {
      const alias = String(source.mine) + '_' + peer + '_' + source.token
      const previous = get(alias, own)
      if (!previous || previous.timestamp <= item.timestamp) put({ ...item, target: alias })
    }
    prune()
    save()
    return item
  }
  function latest(exact: string, merged: string, own: boolean) {
    const a = get(exact, own)
    const b = get(merged, own)
    if (!a) return b?.text || undefined
    if (!b) return a.text || undefined
    const newer =
      b.timestamp > a.timestamp || (b.timestamp === a.timestamp && b.observed > a.observed)
    return (newer ? b : a).text || undefined
  }
  function group(targets: Set<string>) {
    const others: { actor: string; emoji: string }[] = []
    const cutoff = Date.now() - lifetime
    const newest = new Map<string | undefined, Entry>()
    for (const item of entries.values()) {
      if (item.observed <= cutoff || !targets.has(item.target)) continue
      const prior = newest.get(item.actor)
      if (!prior || item.timestamp >= prior.timestamp) newest.set(item.actor, item)
    }
    for (const [actor, item] of newest) {
      if (actor && item.text) others.push({ actor, emoji: item.text })
    }
    return { own: newest.get(undefined)?.text || undefined, others }
  }
  return { bind, reset, get, update, latest, group }
}
