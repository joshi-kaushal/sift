import { personalAlias } from './contacts.js'
import { messageChanges, performAction } from './actions.js'
import type { MessageAction } from '@sift/shared'
import { organization } from './organization.js'
import { address, groupInfo, groupKey, messagePeer } from './groups.js'
import type { Upload } from './upload.js'
import { personalKey, reactionCache } from './reactions.js'
import WebSocket from 'ws'
import { z } from 'zod'
import { attachmentLabel, personalId, groupId, type Message, type ReplyRequest } from '@sift/shared'
import { gateway, gatewayAddress } from './device.js'
import { activity, deliveryOf, incomingId, reactionTarget } from './activity.js'
import type { ReactionRequest, Viewed } from '@sift/shared'

const eventSchema = z.object({
  session: z.literal('default'),
  event: z.enum([
    'message.any',
    'message.edited',
    'message.revoked',
    'message.ack',
    'message.reaction',
  ]),
  payload: z.object({
    body: z.unknown().optional(),
    editedMessageId: z.unknown().optional(),
    revokedMessageId: z.unknown().optional(),
    after: z.unknown().optional(),
    isGroupStatus: z.boolean().nullish(),
    fromMe: z.boolean().nullish(),
    from: z.string().nullish(),
    to: z.string().nullish(),
    id: z.string().min(1).max(256).optional(),
    ack: z.unknown().optional(),
    ackName: z.unknown().optional(),
    timestamp: z.number().int().positive().max(9999999999).optional(),
    reaction: z
      .object({
        text: z.string().max(32),
        messageId: z.string().min(1).max(256),
      })
      .optional(),
  }),
})
const groupEvent = z.object({
  session: z.literal('default'),
  event: z.enum(['group.v2.join', 'group.v2.leave', 'group.v2.update', 'group.v2.participants']),
  payload: z.object({ group: z.object({ id: groupId }) }),
})
type Observer = ReturnType<typeof activity>['observe']
function changeSignal(
  raw: string,
  groups = false,
  observe?: (...args: Parameters<Observer>) => void,
) {
  try {
    const value: unknown = JSON.parse(raw)
    const result = eventSchema.safeParse(value)
    if (!result.success) return groups && groupEvent.safeParse(value).success ? 'group' : false
    const { payload, event } = result.data
    if (payload.isGroupStatus) return false
    observe?.(event, payload)
    const peer = messagePeer(payload)
    if (peer)
      return personalId.safeParse(peer).success || (groups && groupId.safeParse(peer).success)
        ? 'refresh'
        : false
    // Revocations and some outbound echoes omit the peer. Signal a refresh only.
    return event !== 'message.any' || !!payload.id ? 'refresh' : false
  } catch {
    return false
  }
}
export function personalChange(...args: Parameters<typeof changeSignal>) {
  return !!changeSignal(...args)
}
function subscribe(
  key: string,
  notify: (signal: 'ready' | 'refresh' | 'group') => void,
  closed: () => void,
  observe: (...args: Parameters<Observer>) => void,
  scope: 'personal' | 'groups' | 'arrivals',
) {
  const groups = scope === 'groups'
  // WAHA authenticates /ws after the upgrade and ignores the REST key header.
  // Keep this URL inside the private adapter. Never log the URL, socket or errors.
  const socket = new WebSocket(
    'ws://' +
      gatewayAddress() +
      '/ws?session=default&events=message.any&events=message.revoked' +
      (scope === 'arrivals'
        ? ''
        : '&events=message.edited&events=message.ack&events=message.reaction') +
      (groups
        ? '&events=group.v2.join&events=group.v2.leave&events=group.v2.update&events=group.v2.participants'
        : '') +
      '&x-api-key=' +
      encodeURIComponent(key),
    {
      followRedirects: false,
      maxPayload: 2 * 1024 * 1024,
      handshakeTimeout: 8000,
      perMessageDeflate: false,
    },
  )
  let stopped = false
  let alive = false
  const timer = setInterval(() => {
    if (!alive) return socket.terminate()
    alive = false
    if (socket.readyState === WebSocket.OPEN) socket.ping()
  }, 20000)
  socket.on('pong', () => {
    alive = true
  })
  socket.once('pong', () => notify('ready'))
  socket.on('open', () => socket.ping())
  socket.on('message', (data, binary) => {
    if (stopped || binary) return
    const signal = changeSignal(data.toString(), groups, observe)
    if (signal) notify(signal)
  })
  socket.on('error', () => socket.terminate())
  socket.on('close', () => {
    stopped = true
    clearInterval(timer)
    closed()
  })
  return () => {
    stopped = true
    clearInterval(timer)
    socket.terminate()
  }
}

const token = z.object({ id: z.string().regex(/^[a-zA-Z0-9-]{8,128}$/) })
const accepted = z.object({
  id: z.string().min(1).max(256),
  fromMe: z.literal(true),
  timestamp: z.number().int().positive().max(9999999999),
  ack: z.number().nullish(),
  ackName: z.unknown().optional(),
})
const groupAccepted = accepted.partial({ fromMe: true, timestamp: true })
type Operation = { chatId: string; expires: number; token?: string; actual?: string }
export type Live = ReturnType<typeof createLive>
export function createLive(
  key: string,
  transport: typeof fetch = fetch,
  cachePath?: string,
  preferencesPath?: string,
) {
  const call = gateway(key, transport)
  const reactions = reactionCache(key, cachePath)
  const preferences = organization(key, preferencesPath)
  const changes = messageChanges()
  const changing = new Set<string>()
  let account: string[] = []
  const state = activity(reactions, () => account)
  // The inbox and optional push streams can both go away while the device stays linked.
  let stopTracking: (() => void) | undefined
  function trackArrivals() {
    if (stopTracking || !account.length) return
    let retry: NodeJS.Timeout | undefined
    let close: () => void
    function listen() {
      close = subscribe(
        key,
        () => {},
        () => {
          if (stopTracking === stop) retry = setTimeout(listen, 5000)
        },
        (event, payload) => {
          if (event === 'message.revoked') {
            const id = changes.observe(event, payload)
            if (id) state.revoke(id)
          } else if (event === 'message.any' && payload.id && !changes.deleted(payload.id)) {
            state.observe(event, payload)
          }
        },
        'arrivals',
      )
    }
    function stop() {
      stopTracking = undefined
      clearTimeout(retry)
      close()
    }
    listen()
    stopTracking = stop
  }
  const operations = new Map<string, Operation>()
  const reacting = new Set<string>()
  // Several receipts for one person can arrive together. Share only the pending lookup.
  const lookups = new Map<string, Promise<string | undefined>>()
  function lookup(peer: string) {
    const active = lookups.get(peer)
    if (active) return active
    const pending = personalAlias(call, peer).finally(() => {
      if (lookups.get(peer) === pending) lookups.delete(peer)
    })
    lookups.set(peer, pending)
    return pending
  }
  function prune() {
    for (const [id, item] of operations) if (item.expires <= Date.now()) operations.delete(id)
  }
  return {
    bindAccount(id: string | null, lid?: string) {
      if (!id || account[0] !== address(id)) {
        stopTracking?.()
        state.clearActivity()
        changes.clear()
      }
      account = id ? [address(id), ...(lid ? [address(lid)] : [])] : []
      reactions.bind(id)
      preferences.bind(id)
    },
    trackArrivals,
    group: (chatId: string) => groupInfo(call, chatId, account),
    subscribe: (
      notify: Parameters<typeof subscribe>[1],
      closed: () => void,
      groups = false,
      arrival?: (id: string, peer: string, timestamp: number) => void,
    ) =>
      subscribe(
        key,
        notify,
        closed,
        (event, payload) => {
          if (event === 'message.edited' || event === 'message.revoked') {
            const revoked = changes.observe(event, payload)
            if (revoked) state.revoke(revoked)
          }
          if (event === 'message.any' && payload.id && changes.deleted(payload.id)) return
          const change = state.observe(event, payload)
          const { id, from, timestamp } = payload
          if (
            arrival &&
            event === 'message.any' &&
            payload.fromMe === false &&
            id &&
            from &&
            timestamp &&
            (incomingId(id) === from || (groups && groupKey(id, from)?.mine === false))
          )
            arrival(id, from, timestamp)
          if (!change) return
          void lookup(change.peer)
            .then((alias) => {
              if (alias && change.associate(alias)) notify('refresh')
            })
            .catch(() => {
              // A missing alias leaves exact matches available. Never retry a write.
            })
        },
        groups ? 'groups' : 'personal',
      ),
    reset: () => {
      stopTracking?.()
      account = []
      lookups.clear()
      operations.clear()
      reacting.clear()
      changing.clear()
      changes.clear()
      state.reset()
      preferences.reset()
    },
    overview(chat: Parameters<typeof state.overview>[0]) {
      state.overview(chat)
      if (chat.last) chat.last = changes.apply(chat.last)
    },
    deleted: changes.deleted,
    async act(input: MessageAction, authorized: () => boolean) {
      prune()
      const { operationId, messageId } = input
      if (
        !authorized() ||
        operations.has(operationId) ||
        operations.size >= 4096 ||
        changing.has(messageId)
      )
        return false
      const op: Operation = {
        chatId: input.action === 'forward' ? input.destination : input.chatId,
        expires: Date.now() + 8 * 3600000,
      }
      const valid = () => operations.get(operationId) === op && authorized()
      operations.set(operationId, op)
      changing.add(messageId)
      try {
        if (input.action === 'forward')
          op.token = token.parse(await (await call('default/new-message-id')).json()).id
        if (!valid()) return false
        return await performAction(call, input, changes, valid, op.token)
      } finally {
        changing.delete(messageId)
      }
    },
    preferences,
    arrivals: state.arrivals,
    unreadChats: () => state.unreadChats(preferences.quiet),
    async react(input: ReactionRequest, authorized: () => boolean) {
      prune()
      const { operationId, chatId, messageId, reaction } = input
      const group = groupId.safeParse(chatId).success
      if (group && !groupKey(messageId, chatId)) return false
      if (
        !authorized() ||
        operations.has(operationId) ||
        reacting.has(messageId) ||
        operations.size >= 4096
      )
        return false
      const op = { chatId, expires: Date.now() + 8 * 3600000 }
      operations.set(operationId, op)
      reacting.add(messageId)
      try {
        const response = await call('reaction', { session: 'default', messageId, reaction })
        const result = z.object({ id: z.string().min(1).max(256) }).parse(await response.json())
        if (group && !groupKey(result.id, chatId)?.mine) return false
        if (operations.get(operationId) !== op || !authorized()) return false
        reactions.update(
          messageId,
          true,
          {
            text: reaction,
            timestamp: Math.floor(Date.now() / 1000),
            eventId: result.id,
          },
          chatId,
        )
        return true
      } finally {
        reacting.delete(messageId)
      }
    },
    async viewed(input: Viewed, fresh: Message[]) {
      const group = groupId.safeParse(input.chatId).success
      if (
        (!personalId.safeParse(input.chatId).success && !group) ||
        (!input.ids.length && (!input.through || input.receipts)) ||
        fresh.at(-1)?.chatId !== input.chatId ||
        fresh.at(-1)?.id !== input.latest
      )
        return null
      const selected = fresh.filter(
        (m) =>
          m.chatId === input.chatId &&
          m.from === 'them' &&
          !changes.deleted(m.id) &&
          input.ids.includes(m.id),
      )
      if (selected.length !== input.ids.length) return null
      if (input.through && !state.clearThrough(input.chatId, input.through)) return null
      const enabled = preferences.reads[group ? 'group' : 'personal']
      const ids = state.viewed(selected, input.receipts && enabled)
      if (ids.length) {
        await call('sendSeen', {
          session: 'default',
          chatId: input.chatId,
          type: 'read',
          messageIds: ids,
        })
      }
      return { remaining: state.count(input.chatId), counts: state.unreadChats(preferences.quiet) }
    },
    correlate(messages: Message[]) {
      prune()
      for (const [index, original] of messages.entries()) {
        const m = changes.apply(original)
        messages[index] = m
        if (m.deleted) continue
        state.decorate(m)
        if (m.type === 'attachment' && m.viewOnce) continue
        const group = groupId.safeParse(m.chatId).success
        const key = group ? groupKey(m.id, m.chatId) : undefined
        if (group) {
          if (key && key.mine === (m.from === 'me') && m.delivery !== 'failed') {
            m.canQuote = true
            m.canReact = true
          } else {
            delete m.canQuote
            delete m.canReact
          }
        } else if (reactionTarget(m)) {
          m.canReact = true
          m.canQuote = true
        } else {
          delete m.canQuote
        }
        if (m.from !== 'me') continue
        // A merged chat can carry a different LID or phone peer in its serialized ID.
        const outgoing = group ? key : personalKey(m.id)
        const generated = outgoing?.mine ? outgoing.token : undefined
        for (const [id, item] of operations) {
          if (
            item.chatId === m.chatId &&
            (item.actual === m.id || (item.token && item.token === generated))
          ) {
            m.operationId = id
            break
          }
        }
      }
    },
    async send(input: ReplyRequest | Upload, authorized: () => boolean): Promise<Message | null> {
      prune()
      const { chatId, operationId } = input
      if (operations.has(operationId) || operations.size >= 4096) return null
      const op: Operation = { chatId, expires: Date.now() + 8 * 3600000 }
      operations.set(operationId, op)
      const generated = token.parse(await (await call('default/new-message-id')).json())
      op.token = generated.id
      if (!authorized() || operations.get(operationId) !== op) return null
      if ('file' in input) {
        const response = await call(input.method, {
          session: 'default',
          chatId,
          id: op.token,
          file: input.file,
          ...(input.method === 'sendVoice' ? { convert: true } : { caption: input.caption }),
          reply_to: input.replyTo,
          ...(input.method === 'sendVideo' ? { convert: false, asNote: false } : {}),
        })
        // GOWS media sends can return just the serialized ID and raw message.
        const result = z
          .object({
            id: z.string().max(256),
            fromMe: z.literal(true).optional(),
            timestamp: z.number().int().positive().max(9999999999).optional(),
            ack: z.number().nonnegative().nullish(),
            ackName: z.unknown().optional(),
          })
          .parse(await response.json())
        const group = groupId.safeParse(chatId).success
        const target = group ? groupKey(result.id, chatId) : personalKey(result.id)
        if (
          !target?.mine ||
          (group && target.token !== op.token) ||
          operations.get(operationId) !== op
        )
          return null
        op.actual = result.id
        const message: Message = {
          id: result.id,
          chatId,
          operationId,
          from: 'me',
          type: 'attachment',
          text: input.voice ? 'Voice note' : attachmentLabel(input.name, input.caption),
          voice: input.voice,
          at: result.timestamp ? result.timestamp * 1000 : Date.now(),
          delivery: group ? 'sent' : (deliveryOf(result) ?? 'sent'),
          canReact: true,
          canQuote: true,
        }
        state.decorate(message)
        return message
      }
      const { text } = input
      const response = await call('sendText', {
        session: 'default',
        chatId,
        text,
        mentions: input.mentions,
        id: op.token,
        reply_to: input.replyTo,
        linkPreview: false,
        linkPreviewHighQuality: false,
      })
      const group = groupId.safeParse(chatId).success
      const result = (group ? groupAccepted : accepted).parse(await response.json())
      const delivery = deliveryOf(result)
      if (
        operations.get(operationId) !== op ||
        delivery === 'failed' ||
        (result.ack != null && result.ack < 0)
      )
        return null
      if (group) {
        const key = groupKey(result.id, chatId)
        if (!key?.mine || key.token !== op.token) return null
      }
      op.actual = result.id
      const message: Message = {
        id: result.id,
        chatId,
        from: 'me',
        type: 'text',
        text,
        mentions: input.mentions,
        at: result.timestamp ? result.timestamp * 1000 : Date.now(),
        operationId,
        delivery: group && delivery !== 'pending' ? 'sent' : delivery,
      }
      state.decorate(message)
      if (group || reactionTarget(message)) {
        message.canReact = true
        message.canQuote = true
      }
      return message
    },
  }
}
