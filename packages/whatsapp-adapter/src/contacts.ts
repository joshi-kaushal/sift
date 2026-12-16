import { z } from 'zod'
import { contactSchema, contactsPage, type Contact } from '@sift/shared'
import { gateway } from './device.js'

const mapping = z.object({
  lid: z.string().regex(/^[0-9]{1,32}@lid$/),
  pn: z.string().regex(/^[0-9]{1,32}@c\.us$/),
})
// Contacts, events and history can use different addresses for one personal chat.
// Look up only this peer, and never infer aliases from a coincident message token.
export async function personalAlias(call: ReturnType<typeof gateway>, peer: string) {
  const byLid = peer.endsWith('@lid')
  const address = peer.replace(/@s\.whatsapp\.net$/, '@c.us')
  const path = 'default/lids/' + (byLid ? '' : 'pn/') + encodeURIComponent(address)
  const data = mapping.safeParse(await (await call(path)).json())
  if (!data.success) return
  const { lid, pn } = data.data
  if (byLid && lid === peer) return pn
  if (!byLid && pn === address) return lid
}

const limit = 200
export type Contacts = ReturnType<typeof createContacts>
export function createContacts(key: string, transport: typeof fetch = fetch) {
  const call = gateway(key, transport)
  return {
    async page(offset: number) {
      const response = await call(
        'contacts/all?session=default&sortBy=id&sortOrder=asc&limit=' + limit + '&offset=' + offset,
      )
      const rows = z
        .array(z.unknown())
        .max(limit)
        .parse(await response.json())
      const people = new Map<string, Contact>()
      for (const row of rows) {
        // GOWS name is the saved name. A public pushname is insufficient.
        const parsed = saved.safeParse(row)
        if (!parsed.success) continue
        const { name, id } = parsed.data
        const number = /^(\d+)@(?:c\.us|s\.whatsapp\.net)$/.exec(id)?.[1]
        const address = number ? number + '@c.us' : id
        people.set(address, { name, id: address, phone: number ? '+' + number : undefined })
      }
      return contactsPage.parse({
        contacts: [...people.values()],
        next: rows.length === limit ? offset + limit : null,
      })
    },
    async resolve(id: string, listed: Set<string>) {
      if (listed.has(id)) return id
      // Only reuse an alternate address confirmed for this exact contact.
      if (!id.endsWith('@lid') && ![...listed].some((key) => key.endsWith('@lid'))) return id
      const alias = await personalAlias(call, id).catch(() => undefined)
      return alias && (listed.has(alias) || id.endsWith('@lid')) ? alias : id
    },
  }
}
const saved = contactSchema.pick({ id: true, name: true }).strip()
