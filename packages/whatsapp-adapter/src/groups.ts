import { z } from 'zod'
import { groupId, groupInfoSchema, personalId, type GroupMember } from '@sift/shared'
import type { gateway } from './device.js'
import { personalAlias } from './contacts.js'

// GOWS puts the group in "from" and the participant in "to" in both directions.
export function messagePeer(item: {
  from?: string | null
  to?: string | null
  fromMe?: boolean | null
}) {
  if (groupId.safeParse(item.from).success) return item.from
  return item.fromMe ? item.to : item.from
}

// The pinned GOWS serializer appends the individual sender for groups.
export function groupKey(id: string, chatId: string) {
  const [direction, chat, token, participant, ...extra] = id.split('_')
  if (
    (direction !== 'true' && direction !== 'false') ||
    chat !== chatId ||
    !groupId.safeParse(chat).success ||
    !token ||
    !/^[a-zA-Z0-9-]{1,128}$/.test(token) ||
    !personalId.safeParse(participant).success ||
    extra.length
  )
    return
  return { mine: direction === 'true', token, participant }
}

export const address = (id: string) => id.replace(/@s\.whatsapp\.net$/, '@c.us')
const optionalAddress = z.union([personalId, z.literal('')]).nullish()
const participant = z.object({
  JID: personalId,
  PhoneNumber: optionalAddress,
  LID: optionalAddress,
  DisplayName: z.string().nullish(),
  IsAdmin: z.boolean().optional(),
  IsSuperAdmin: z.boolean().optional(),
})
const rawGroup = z.object({
  JID: groupId,
  Name: z.string().nullish(),
  Topic: z.string().nullish(),
  IsAnnounce: z.boolean(),
  Participants: participant.array().max(4096),
})

export async function groupInfo(
  call: ReturnType<typeof gateway>,
  chatId: string,
  account: readonly string[],
) {
  const response = await call('default/groups/' + encodeURIComponent(groupId.parse(chatId)))
  const data = rawGroup.parse(await response.json())
  if (data.JID !== chatId) throw Error('Unexpected group')
  const members = new Map<string, GroupMember>()
  for (const p of data.Participants) {
    const addresses = [p.JID, p.PhoneNumber, p.LID].filter((v): v is string => !!v).map(address)
    const lid = addresses.find((a) => a.endsWith('@lid'))
    const id = addresses.find((a) => a.endsWith('@c.us')) ?? addresses[0]
    members.set(id, {
      id,
      lid,
      name: p.DisplayName?.trim().slice(0, 128) || undefined,
      role: p.IsSuperAdmin ? 'Owner' : p.IsAdmin ? 'Admin' : 'Member',
      me: addresses.some((a) => account.includes(a)),
    })
  }
  const people = [...members.values()]
  // A phone-only session can be listed under only its linked ID in a group.
  let self = people.find((p) => p.me)
  if (!self && account.length === 1) {
    const alias = await personalAlias(call, account[0]).catch(() => undefined)
    if (alias) {
      self = people.find((p) => p.id === alias || p.lid === alias)
      if (self) self.me = true
    }
  }
  return groupInfoSchema.parse({
    id: chatId,
    name: data.Name?.trim().slice(0, 256) ?? '',
    description: data.Topic?.trim().slice(0, 4096) ?? '',
    adminsOnly: data.IsAnnounce,
    canPost: !!self && (!data.IsAnnounce || self.role !== 'Member'),
    members: people,
  })
}
