import { z } from 'zod'
import {
  changedMessage,
  editDeadline,
  groupId,
  messageOptions,
  type Message,
  type MessageAction,
} from '@sift/shared'
import type { gateway } from './device.js'
import { actionSource } from './inbox.js'
import { address, groupKey } from './groups.js'
import { personalKey } from './reactions.js'
import { personalAlias } from './contacts.js'

type Call = ReturnType<typeof gateway>
type Revision = { text?: string; timestamp: number; expiry: NodeJS.Timeout }
const token = z.string().regex(/^[A-Za-z0-9-]{1,128}$/)
const envelope = z.object({
  id: z.string().max(256),
  fromMe: z.boolean(),
  from: z.string().nullish(),
  to: z.string().nullish(),
  timestamp: z.number().int().positive(),
  isGroupStatus: z.literal(false).nullish(),
})
const edit = envelope.extend({ editedMessageId: token, body: z.string().trim().min(1).max(4096) })
const revoke = z.object({ revokedMessageId: token, after: envelope })

// Only observed changes live here. A deletion always wins over a late edit.
export function messageChanges() {
  const items = new Map<string, Revision>()
  function discard(id: string) {
    clearTimeout(items.get(id)?.expiry)
    items.delete(id)
  }
  function remember(id: string, timestamp: number, text?: string) {
    const previous = items.get(id)
    if (previous && (!previous.text || (text && previous.timestamp > timestamp))) return
    discard(id)
    const expiry = setTimeout(() => items.delete(id), 8 * 3600000).unref()
    items.set(id, { text, timestamp, expiry })
    while (items.size > 512) discard(items.keys().next().value!)
  }
  function observe(event: string, raw: unknown) {
    const edited = event === 'message.edited' ? edit.safeParse(raw).data : undefined
    const removed = event === 'message.revoked' ? revoke.safeParse(raw).data : undefined
    const source = edited ?? removed?.after
    const original = edited?.editedMessageId ?? removed?.revokedMessageId
    if (!source || !original) return
    const peer = source.fromMe ? (source.to ?? source.from) : source.from
    if (!peer) return
    const key = groupKey(source.id, peer) ?? personalKey(source.id)
    if (!key || key.mine !== source.fromMe || ('peer' in key && key.peer !== peer)) return
    const parts = source.id.split('_')
    parts[2] = original
    const target = parts.join('_')
    remember(target, source.timestamp, edited?.body)
    if (removed) return target
  }
  function apply(message: Message): Message {
    const item = items.get(message.id)
    if (!item || (item.text && message.type !== 'text')) return message
    return changedMessage(message, item.text)
  }
  return {
    apply,
    observe,
    remember,
    deleted: (id: string) => {
      const item = items.get(id)
      return !!item && !item.text
    },
    clear: () => {
      for (const id of items.keys()) discard(id)
    },
  }
}

export async function performAction(
  call: Call,
  input: MessageAction,
  changes: ReturnType<typeof messageChanges>,
  authorized: () => boolean,
  reserved?: string,
) {
  const { chatId, messageId, action } = input
  const key = groupId.safeParse(chatId).success
    ? groupKey(messageId, chatId)
    : personalKey(messageId)
  if (!key || (action !== 'forward' && !key.mine) || changes.deleted(messageId)) return false
  if ('peer' in key && address(key.peer) !== address(chatId)) {
    const alias = await personalAlias(call, key.peer)
    if (alias !== address(chatId)) return false
  }
  const source = await actionSource(call, chatId, messageId).catch(() => undefined)
  if (!source || key.mine !== (source.message.from === 'me')) return false
  const current = changes.apply({ ...source.message, canReact: true })
  if (!messageOptions(current)[action] || current.text !== input.expected || !authorized())
    return false
  // Native forwarding reads the stored original. Do not forward a stale pre-edit copy.
  if (action === 'forward' && (!reserved || source.message.text !== current.text)) return false
  if (action === 'edit' && (input.text === current.text || Date.now() >= editDeadline(current)))
    return false
  const response =
    action === 'forward'
      ? await call('forwardMessage', {
          session: 'default',
          chatId: input.destination,
          messageId,
          id: reserved,
        })
      : action === 'edit'
        ? await call(
            source.path,
            { text: input.text, linkPreview: false, linkPreviewHighQuality: false },
            'application/json',
            'PUT',
          )
        : await call(source.path, undefined, 'application/json', 'DELETE')
  const result = z
    .object({
      id: z.string().max(256),
      fromMe: z.literal(true).optional(),
      ack: z.number().nonnegative().nullish(),
    })
    .parse(await response.json())
  const to = action === 'forward' ? input.destination : chatId
  const ack = groupId.safeParse(to).success ? groupKey(result.id, to) : personalKey(result.id)
  if (
    !ack?.mine ||
    ('peer' in ack && address(ack.peer) !== address(to)) ||
    (action === 'forward' && ack.token !== reserved)
  )
    throw Error('Unconfirmed message action')
  if (action !== 'forward' && authorized())
    changes.remember(
      messageId,
      Math.floor(Date.now() / 1000),
      action === 'edit' ? input.text : undefined,
    )
  return true
}
