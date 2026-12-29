import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { trustedSnapshot, type TrustedRecord } from '@sift/shared'

// One writer on the owner volume. Authenticate the snapshot against the current
// owner configuration so changing either factor or the origin invalidates it.
export function trustedBrowsers(file: string, origin: string, record: Buffer, secret: string) {
  function seal(body: string) {
    return createHmac('sha256', record)
      .update(JSON.stringify(['Sift trusted browsers v1', origin, secret, body]))
      .digest()
  }
  function load(): TrustedRecord[] {
    let data: Buffer
    try {
      data = readFileSync(file)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw error
    }
    const body = data.subarray(32).toString()
    if (data.length <= 32 || !timingSafeEqual(data.subarray(0, 32), seal(body))) return []
    return trustedSnapshot.parse(JSON.parse(body))
  }
  let entries = load()

  // Serialize rare login/revocation writes. Do not acknowledge a change until
  // the bounded snapshot has been flushed and atomically replaced.
  function save(next: TrustedRecord[]) {
    const body = JSON.stringify(trustedSnapshot.parse(next))
    writeFileSync(file + '.next', Buffer.concat([seal(body), Buffer.from(body)]), {
      mode: 0o600,
      flush: true,
    })
    renameSync(file + '.next', file)
    entries = next
  }
  return {
    active(now: number) {
      return entries.filter((entry) => entry.expiresAt > now)
    },
    replace(previous: string, now: number, trust?: { hash: string; expiresAt: number }) {
      const next = entries.filter((entry) => entry.hash !== previous && entry.expiresAt > now)
      if (!trust && next.length === entries.length) return
      if (trust) next.push({ ...trust, id: randomUUID() })
      const removed = next.length > 16 ? next.shift() : undefined
      save(next)
      return removed?.hash
    },
    clear() {
      if (entries.length) save([])
    },
  }
}
