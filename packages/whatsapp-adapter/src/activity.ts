import { personalId, type Delivery, type Message, type Chat } from '@sift/shared'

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

interface Signal extends Receipt {
  timestamp?: number
  reaction?: { text: string; messageId: string }
  id?: string
  fromMe?: boolean | null
  from?: string | null
  to?: string | null
  isGroupStatus?: boolean | null
}
type Change = { text: string; timestamp: number; eventId: string }
type RecordState = {
  reaction?: Change
  myReaction?: Change
  at: number
  delivery?: Delivery
  peer?: string
  chat?: string
  fresh?: boolean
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

const emoji = new Intl.Segmenter('en', { granularity: 'grapheme' })
function personalKey(id: string) {
  const parts = /^(true|false)_([0-9]{1,32}@(lid|c\.us|s\.whatsapp\.net))_([A-Za-z0-9-]+)$/.exec(id)
  if (parts) return { mine: parts[1] === 'true', peer: parts[2], token: parts[4] }
}
export function reactionTarget(message: Message) {
  return (
    personalId.safeParse(message.chatId).success &&
    personalKey(message.id)?.mine === (message.from === 'me') &&
    message.delivery !== 'failed'
  )
}
function latest(a?: Change, b?: Change) {
  if (!a) return b
  return b && b.timestamp > a.timestamp ? b : a
}
function validReaction(text: string) {
  return (
    text === '' ||
    (text.length <= 32 &&
      /[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3]/u.test(text) &&
      [...emoji.segment(text)].length === 1)
  )
}

// Retain only bounded, short-lived activity for this linked account.
export function activity() {
  const records = new Map<string, RecordState>()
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
  function updateReaction(id: string, own: boolean, change: Change) {
    const target = record(id)
    const field = own ? 'myReaction' : 'reaction'
    const old = target[field]
    // Preserve empty reactions as tombstones against older events.
    if (!old || (change.timestamp >= old.timestamp && change.eventId !== old.eventId))
      target[field] = change
  }
  function observe(event: string, payload: Signal) {
    trim()
    const { id, from, fromMe } = payload
    if (!id || payload.isGroupStatus) return
    if (event === 'message.reaction') {
      const { reaction, timestamp } = payload
      const actor = personalKey(id)
      const target = reaction && personalKey(reaction.messageId)
      if (
        !actor ||
        actor.mine !== fromMe ||
        !target ||
        !reaction ||
        !timestamp ||
        !validReaction(reaction.text) ||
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
      updateReaction(key, fromMe, change)
      const field = fromMe ? 'myReaction' : 'reaction'
      if (records.get(key)?.[field] !== change) return
      return {
        peer: actor.peer,
        associate(alias: string) {
          // Ignore late lookups after replacement, removal, expiry or unlink.
          trim()
          if (records.get(key)?.[field] !== change) return false
          updateReaction(keyFor(alias), fromMe, change)
          return true
        },
      }
    }
    if (
      event === 'message.ack' &&
      fromMe === true &&
      /^true_[0-9]+@(lid|c\.us|s\.whatsapp\.net)_/.test(id)
    ) {
      advance(id, deliveryOf(payload))
    }
    if (event === 'message.any' && fromMe === false && from && incomingId(id) === from) {
      const item = record(id)
      item.peer = from
      item.fresh ??= true
    }
  }
  function decorate(message: Message) {
    trim()
    if (!personalId.safeParse(message.chatId).success) return
    const key = personalKey(message.id)
    if (key && key.mine === (message.from === 'me')) {
      const exact = records.get(message.id)
      const merged = records.get(String(key.mine) + '_' + message.chatId + '_' + key.token)
      message.reaction = latest(exact?.reaction, merged?.reaction)?.text || undefined
      message.myReaction = latest(exact?.myReaction, merged?.myReaction)?.text || undefined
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
  function overview(chat: Chat) {
    if (chat.kind !== 'personal') return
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
        incomingId(message.id) &&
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
    decorate,
    overview,
    viewed,
    count,
    updateReaction,
    reset: () => records.clear(),
  }
}
