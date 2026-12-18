import { hkdfSync } from 'node:crypto'
import { rmSync } from 'node:fs'
import {
  personalId,
  pinLimit,
  savedChat,
  readSettings,
  type ReadChange,
  type ChatPreferences,
  type OrganizeRequest,
  type InboxScope,
} from '@sift/shared'
import { readSnapshot, writeSnapshot } from './snapshot.js'

const defaults = { pinned: false, muted: false, archived: false }
const limit = 4096
export type Organization = ReturnType<typeof organization>

export function organization(secret: string, path?: string) {
  const readPath = path && path + '.reads'
  const initial = { personal: true, group: true }
  const paused = { personal: false, group: false }
  let reads = path ? paused : initial
  let readKey: Buffer | undefined
  let entries = new Map<string, ChatPreferences>()
  let account: string | undefined
  let key: Buffer | undefined
  let revision = 0
  let accountRevision = 0
  let reliable = !path
  function reset() {
    reliable = !path
    accountRevision++
    entries.clear()
    reads = path ? paused : initial
    readKey = undefined
    account = key = undefined
    revision++
    for (const file of [path, readPath]) {
      if (!file) continue
      try {
        rmSync(file, { force: true })
        rmSync(file + '.tmp', { force: true })
      } catch {
        console.warn('Chat preference cleanup failed')
      }
    }
  }
  function bind(id: string | null) {
    if (!id) return reset()
    if (account === id) return
    entries.clear()
    account = personalId.parse(id)
    accountRevision++
    reliable = true
    reads = initial
    revision++
    if (!path || !readPath) return
    readKey = Buffer.from(hkdfSync('sha256', secret, id, 'sift/reads/v1', 32))
    try {
      reads = readSettings.parse(readSnapshot(readPath, readKey))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        reads = paused
        console.warn('Read preferences unavailable. Receipts paused.')
      }
    }
    key = Buffer.from(hkdfSync('sha256', secret, id, 'sift/organization/v1', 32))
    try {
      const saved = savedChat.array().max(limit).parse(readSnapshot(path, key))
      for (const { chatId, ...flags } of saved) entries.set(chatId, flags)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
      reliable = false
      // Never expose another account's preferences or partially apply a corrupt file.
      console.warn('Chat preferences unavailable')
    }
  }
  function ids(scope: InboxScope, field: 'pinned' | 'archived') {
    const result: string[] = []
    for (const [id, flags] of entries) {
      if (flags[field] && (scope === 'All' || (scope === 'Groups') === id.endsWith('@g.us')))
        result.push(id)
    }
    return result
  }
  function change({ chatId, setting, enabled }: OrganizeRequest) {
    const old = entries.get(chatId) ?? defaults
    if (old[setting] === enabled) return old
    if (
      setting === 'pinned' &&
      enabled &&
      (old.archived || ids('All', 'pinned').length >= pinLimit)
    )
      return null
    const flags = { ...old, [setting]: enabled }
    if (flags.archived) flags.pinned = false
    const next = new Map(entries)
    if (flags.archived || flags.pinned || flags.muted) next.set(chatId, flags)
    else next.delete(chatId)
    if (next.size > limit) return null
    if (path) {
      if (!key) throw Error()
      writeSnapshot(
        path,
        key,
        Array.from(next, ([chatId, prefs]) => ({ chatId, ...prefs })),
      )
    }
    entries = next
    revision++
    return flags
  }
  return {
    get accountRevision() {
      return accountRevision
    },
    get reliable() {
      return reliable
    },
    get reads() {
      return { ...reads }
    },
    setRead({ kind, enabled }: ReadChange) {
      const next = { ...reads, [kind]: enabled }
      if (readPath) {
        if (!readKey) throw Error()
        writeSnapshot(readPath, readKey, next)
      }
      reads = next
      return { ...reads }
    },
    bind,
    reset,
    change,
    ids,
    get: (id: string) => entries.get(id),
    quiet: (id: string) => !!(entries.get(id)?.muted || entries.get(id)?.archived),
    get revision() {
      return revision
    },
  }
}
