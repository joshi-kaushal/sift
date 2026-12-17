import { hkdfSync } from 'node:crypto'
import { existsSync, rmSync } from 'node:fs'
import {
  personalId,
  pinLimit,
  savedChat,
  type ChatPreferences,
  type OrganizeRequest,
  type InboxScope,
} from '@sift/shared'
import { readSnapshot, writeSnapshot } from './snapshot.js'

const defaults = { pinned: false, muted: false, archived: false }
const limit = 4096
export type Organization = ReturnType<typeof organization>

export function organization(secret: string, path?: string) {
  let entries = new Map<string, ChatPreferences>()
  let account: string | undefined
  let key: Buffer | undefined
  let revision = 0
  function reset() {
    entries.clear()
    account = key = undefined
    revision++
    if (path) {
      try {
        rmSync(path, { force: true })
        rmSync(path + '.tmp', { force: true })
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
    revision++
    if (!path) return
    key = Buffer.from(hkdfSync('sha256', secret, id, 'sift/organization/v1', 32))
    if (!existsSync(path)) return
    try {
      const saved = savedChat.array().max(limit).parse(readSnapshot(path, key))
      for (const { chatId, ...flags } of saved) entries.set(chatId, flags)
    } catch {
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
