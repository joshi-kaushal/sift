import { personalKey, reactionCache } from './reactions.js'
import { address, groupKey, messagePeer } from './groups.js'
import { groupId, personalId, type Delivery, type Message, type Chat } from '@sift/shared'

const acknowledgements = [
  ['ERROR', 'failed'],
  ['PENDING', 'pending'],
  ['SERVER', 'sent'],
  ['DEVICE', 'delivered'],
  ['READ', 'read'],
  ['PLAYED', 'played'],
] as const
interface Receipt {
  ack?: unknown
  ackName?: unknown
}
export function deliveryOf({ ack, ackName }: Receipt): Delivery | undefined {
  if (ack == null) return acknowledgements.find(([name]) => name === ackName)?.[1]
  if (typeof ack !== 'number' || !Number.isInteger(ack)) return
  const row = acknowledgements[ack + 1]
  if (row && (ackName == null || ackName === row[0])) return row[1]
}
export function incomingId(id: string) {
  return /^false_([0-9]{1,32}@(c\.us|lid|s\.whatsapp\.net))_[A-Za-z0-9-]+$/.exec(id)?.[1]
}

export function mediaToken(id: string, chatId: string, fromMe: boolean) {
  const key = personalId.safeParse(chatId).success ? personalKey(id) : groupKey(id, chatId)
  return key?.mine === fromMe ? key.token : undefined
}

interface Signal extends Receipt {
  timestamp?: number
  reaction?: { text: string; messageId: string }
  id?: string
  fromMe?: boolean | null
  from?: string | null
  to?: string | null
  isGroupStatus?: boolean | null
}
type RecordState = {
  at: number
  delivery?: Delivery
  peer?: string
  chat?: string
  fresh?: boolean
  arrival?: number
  submitted?: boolean
}
const ranks: Record<Delivery, number> = {
  pending: 0,
  failed: 1,
  sent: 2,
  delivered: 3,
  read: 4,
  played: 5,
}

export function reactionTarget(message: Message) {
  return (
    personalId.safeParse(message.chatId).success &&
    personalKey(message.id)?.mine === (message.from === 'me') &&
    message.delivery !== 'failed'
  )
}

// Read and delivery activity remains in memory only.
export function activity(reactions = reactionCache(), linkedIds: () => string[] = () => []) {
  const records = new Map<string, RecordState>()
  let sequence = 0
  function trim() {
    const cutoff = Date.now() - 8 * 3600000
    for (const [id, item] of records) {
      if (item.at > cutoff && records.size <= 4096) break
      records.delete(id)
    }
  }
  function record(id: string) {
    let current = records.get(id)
    if (!current) {
      current = { at: Date.now() }
      records.set(id, current)
      trim()
    }
    return current
  }
  function advance(id: string, value?: Delivery) {
    const old = records.get(id)?.delivery
    if (value && (!old || ranks[value] > ranks[old])) {
      record(id).delivery = value
      return value
    }
    return old
  }
  function observe(event: string, payload: Signal) {
    trim()
    const { id, from, fromMe } = payload
    if (!id || payload.isGroupStatus) return
    if (event === 'message.reaction') {
      const { reaction, timestamp } = payload
      const group = messagePeer(payload) ?? from
      if (group && groupId.safeParse(group).success) {
        const actor = groupKey(id, group)
        if (
          !reaction ||
          !timestamp ||
          !actor ||
          actor.mine !== fromMe ||
          !groupKey(reaction.messageId, group)
        )
          return
        reactions.update(reaction.messageId, fromMe, {
          text: reaction.text,
          timestamp,
          eventId: id,
          actor: fromMe ? undefined : address(actor.participant),
        })
        return
      }
      const actor = personalKey(id)
      const target = reaction && personalKey(reaction.messageId)
      if (
        !actor ||
        actor.mine !== fromMe ||
        !target ||
        !reaction ||
        !timestamp ||
        (fromMe ? (payload.to ?? from) !== actor.peer : from !== actor.peer)
      )
        return
      // GOWS can serialize a received target from the reacting phone's perspective.
      // Reverse its direction in that case. Always route via the event's verified chat.
      const mine = !fromMe && actor.peer !== target.peer ? !target.mine : target.mine
      const keyFor = (peer: string) => String(mine) + '_' + peer + '_' + target.token
      const key = keyFor(actor.peer)
      const change = {
        text: reaction.text,
        timestamp,
        eventId: id,
      }
      const saved = reactions.update(key, fromMe, change)
      if (!saved) return
      return {
        peer: actor.peer,
        associate(alias: string) {
          // Ignore late lookups after replacement, removal, expiry or unlink.
          if (reactions.get(key, fromMe) !== saved) return false
          return !!reactions.update(keyFor(alias), fromMe, change)
        },
      }
    }
    if (event === 'message.ack' && fromMe === true) {
      const target = personalKey(id)
      const value = deliveryOf(payload)
      if (!target?.mine || !value) return
      advance(id, value)
      if (value !== 'read' && value !== 'played') return
      const source = records.get(id)
      return {
        peer: target.peer,
        associate(alias: string) {
          trim()
          if (!source || records.get(id) !== source) return false
          const alternate = 'true_' + alias + '_' + target.token
          const old = records.get(alternate)?.delivery
          return advance(alternate, value) !== old
        },
      }
    }
    if (event === 'message.any' && fromMe === false && from) {
      if (incomingId(id) !== from && groupKey(id, from)?.mine !== false) return
      const item = record(id)
      item.peer = from
      if (item.fresh === undefined) item.arrival = ++sequence
      item.fresh ??= true
    }
  }
  function decorate(message: Message) {
    trim()
    if (groupId.safeParse(message.chatId).success) {
      const key = groupKey(message.id, message.chatId)
      if (!key || key.mine !== (message.from === 'me')) return
      // A reacting device can describe our outgoing message as incoming.
      // Keep the group, token and verified author fixed across representations.
      const targets = new Set([message.id])
      const ids = linkedIds()
      if (key.mine && ids.includes(address(key.participant))) {
        for (const id of ids) {
          const suffix = '_' + message.chatId + '_' + key.token + '_' + id
          targets.add('true' + suffix)
          targets.add('false' + suffix)
        }
      }
      const { own, others } = reactions.group(targets)
      message.myReaction = own
      if (others.length) message.groupReactions = others
      else delete message.groupReactions
      const item = records.get(message.id)
      if (item?.peer === message.chatId && item.fresh && message.from === 'them')
        message.newInSift = true
      return
    }
    if (!personalId.safeParse(message.chatId).success) return
    const key = personalKey(message.id)
    if (key && key.mine === (message.from === 'me')) {
      const merged = String(key.mine) + '_' + message.chatId + '_' + key.token
      message.reaction = reactions.latest(message.id, merged, false)
      message.myReaction = reactions.latest(message.id, merged, true)
    }
    if (message.from === 'me') {
      message.delivery = advance(message.id, message.delivery)
    } else {
      const item = records.get(message.id)
      if (item) {
        if (item.peer && item.chat !== message.chatId) {
          for (const other of records.values())
            if (other.peer === item.peer && !other.chat) other.chat = message.chatId
        }
        item.chat = message.chatId
        message.newInSift = item.fresh || undefined
      }
    }
  }
  function count(chatId: string) {
    trim()
    let total = 0
    for (const item of records.values())
      if (item.fresh && (item.chat ?? item.peer) === chatId) total++
    return total
  }
  function unreadChats(quiet?: (id: string) => boolean) {
    trim()
    const chats = new Set<string>()
    for (const item of records.values()) {
      const chat = item.chat ?? item.peer
      if (item.fresh && chat && !quiet?.(chat)) chats.add(chat)
    }
    let group = 0
    for (const chat of chats) if (chat.endsWith('@g.us')) group++
    return { personal: chats.size - group, group }
  }
  function overview(chat: Chat) {
    if (chat.last) decorate(chat.last)
    chat.newInSift = count(chat.id) || undefined
  }
  function viewed(messages: Message[], receipts: boolean) {
    const ids: string[] = []
    for (const message of messages) {
      if (message.from !== 'them') continue
      const item = record(message.id)
      item.fresh = false
      if (
        receipts &&
        message.receiptEligible &&
        message.type === 'text' &&
        (incomingId(message.id) || groupKey(message.id, message.chatId)?.mine === false) &&
        !item.submitted
      ) {
        item.submitted = true
        ids.push(message.id)
      }
    }
    return ids
  }
  return {
    observe,
    clearActivity: () => records.clear(),
    arrivals(chatId: string) {
      const total = count(chatId)
      return total ? { count: total, through: sequence } : undefined
    },
    clearThrough(chatId: string, through: number) {
      // Only advance Sift's local badge. Receipt submission has its own explicit targets.
      if (through > sequence) return false
      for (const item of records.values()) {
        if (
          item.fresh &&
          (item.chat ?? item.peer) === chatId &&
          item.arrival !== undefined &&
          item.arrival <= through
        )
          item.fresh = false
      }
      return true
    },
    revoke: (id: string) => records.delete(id),
    decorate,
    overview,
    viewed,
    count,
    unreadChats,
    reset: () => {
      records.clear()
      reactions.reset()
    },
  }
}
