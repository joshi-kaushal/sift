import WebSocket from 'ws'
import { z } from 'zod'
import { personalId, groupId, type Message, type Send } from '@sift/shared'
import { gateway } from './device.js'

const eventSchema = z.object({
  session: z.literal('default'),
  event: z.enum(['message.any', 'message.edited', 'message.revoked']),
  payload: z.object({
    isGroupStatus: z.boolean().nullish(),
    fromMe: z.boolean().nullish(),
    from: z.string().nullish(),
    to: z.string().nullish(),
    id: z.string().min(1).optional(),
  }),
})
export function personalChange(raw: string, groups = false) {
  try {
    const result = eventSchema.safeParse(JSON.parse(raw))
    if (!result.success) return false
    const { payload, event } = result.data
    if (payload.isGroupStatus) return false
    const peer = payload.fromMe ? payload.to : payload.from
    if (peer)
      return personalId.safeParse(peer).success || (groups && groupId.safeParse(peer).success)
    // Revocations and some outbound echoes omit the peer. Signal a refresh only.
    return event !== 'message.any' || !!payload.id
  } catch {
    return false
  }
}
function subscribe(
  key: string,
  notify: (signal: 'ready' | 'refresh') => void,
  closed: () => void,
  groups = false,
) {
  // WAHA authenticates /ws after the upgrade and ignores the REST key header.
  // Keep this URL inside the private adapter. Never log the URL, socket or errors.
  const socket = new WebSocket(
    'ws://sift-gateway:3000/ws?session=default&events=message.any&events=message.edited&events=message.revoked&x-api-key=' +
      encodeURIComponent(key),
    {
      followRedirects: false,
      maxPayload: 2 * 1024 * 1024,
      handshakeTimeout: 8000,
      perMessageDeflate: false,
    },
  )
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
    if (!binary && personalChange(data.toString(), groups)) notify('refresh')
  })
  socket.on('error', () => socket.terminate())
  socket.on('close', () => {
    clearInterval(timer)
    closed()
  })
  return () => {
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
})
type Operation = { chatId: string; expires: number; token?: string; actual?: string }
export type Live = ReturnType<typeof createLive>
export function createLive(key: string, transport: typeof fetch = fetch) {
  const call = gateway(key, transport)
  const operations = new Map<string, Operation>()
  function prune() {
    for (const [id, item] of operations) if (item.expires <= Date.now()) operations.delete(id)
  }
  return {
    subscribe: (notify: Parameters<typeof subscribe>[1], closed: () => void, groups = false) =>
      subscribe(key, notify, closed, groups),
    reset: () => operations.clear(),
    correlate(messages: Message[]) {
      prune()
      for (const m of messages) {
        if (m.type !== 'text' || m.from !== 'me') continue
        // A merged chat can carry a different LID or phone peer in its serialized ID.
        const generated = /^true_[0-9]+@(?:lid|c\.us|s\.whatsapp\.net)_([a-zA-Z0-9-]+)$/.exec(
          m.id,
        )?.[1]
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
    async send(input: Send, authorized: () => boolean): Promise<Message | null> {
      prune()
      const { chatId, text, operationId } = input
      if (operations.has(operationId) || operations.size >= 4096) return null
      const op: Operation = { chatId, expires: Date.now() + 8 * 3600000 }
      operations.set(operationId, op)
      const generated = token.parse(await (await call('default/new-message-id')).json())
      op.token = generated.id
      if (!authorized() || operations.get(operationId) !== op) return null
      const response = await call('sendText', {
        session: 'default',
        chatId,
        text,
        id: op.token,
        linkPreview: false,
        linkPreviewHighQuality: false,
      })
      const result = accepted.parse(await response.json())
      if (result.ack != null && result.ack < 0) return null
      op.actual = result.id
      return {
        id: result.id,
        chatId,
        from: 'me',
        type: 'text',
        text,
        at: result.timestamp * 1000,
        operationId,
      }
    },
  }
}
