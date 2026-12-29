import { createHash } from 'node:crypto'
import { personalKey } from './reactions.js'
import { download } from './download.js'
import { z } from 'zod'
import {
  mergeMessages,
  quoteExcerpt,
  overviewSchema,
  pageSchema,
  personalId,
  groupId,
  type InboxScope,
  personalQuery,
  type Message,
  type Quote,
} from '@sift/shared'
import { gateway } from './device.js'
import { photoLoader, type PhotoLoader } from './photo.js'
import { deliveryOf, incomingId } from './activity.js'
import { address, groupKey, messagePeer } from './groups.js'
import type { Organization } from './organization.js'

const summary = z.object({
  id: z.string(),
  name: z.string().nullish(),
  lastMessage: z.unknown().optional(),
  picture: z.string().nullish(),
})
function fields(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}
const contentKeys = [
  'extendedTextMessage',
  'imageMessage',
  'videoMessage',
  'audioMessage',
  'documentMessage',
  'stickerMessage',
]
function isViewOnce(value: unknown) {
  const m = fields(value)
  return (
    m.IsViewOnce === true ||
    m.IsViewOnceV2 === true ||
    m.IsViewOnceV2Extension === true ||
    m.viewOnce === true ||
    m.viewOnceMessage != null ||
    m.viewOnceMessageV2 != null ||
    m.viewOnceMessageV2Extension != null ||
    contentKeys.some((key) => fields(m[key]).viewOnce === true)
  )
}
const onceReply: Quote = { kind: 'viewOnce', text: 'Reply to view once message' }
// Extract labels before Zod strips gateway-specific fields. Never copy the quoted payload.
function indicators(raw: unknown) {
  const row = fields(raw)
  const data = fields(row._data)
  const message = fields(data.Message)
  const reply = fields(row.replyTo)
  const context = fields(contentKeys.map((key) => fields(message[key]).contextInfo).find(Boolean))
  const viewOnce =
    isViewOnce(data) || isViewOnce(message) || isViewOnce(data.RawMessage) || row.viewOnce === true
  const quoted = fields(reply._data)
  let specialQuote: Quote | undefined
  if (context.remoteJID === 'status@broadcast' || reply.participant === 'status@broadcast') {
    specialQuote = { kind: 'status', text: 'Reply to status' }
  } else if (
    isViewOnce(context.quotedMessage) ||
    isViewOnce(quoted) ||
    isViewOnce(quoted.Message) ||
    isViewOnce(reply)
  ) {
    specialQuote = onceReply
  }
  return { viewOnce, specialQuote }
}
const entryFields = z.object({
  id: z.string().min(1).max(256),
  timestamp: z.number().int().min(0).max(9999999999),
  fromMe: z.boolean(),
  ack: z.unknown().optional(),
  ackName: z.unknown().optional(),
  from: z.string().nullish(),
  to: z.string().nullish(),
  body: z.string().nullish(),
  replyTo: z
    .object({
      id: z.string().regex(/^[A-Za-z0-9-]{1,256}$/),
      body: z.string().nullish(),
      participant: z.string().nullish(),
      hasMedia: z.boolean(),
    })
    .nullish()
    .catch(null),
  isGroupStatus: z.boolean().nullish(),
  participant: z.string().nullish(),
  _data: z
    .object({
      Info: z.object({ PushName: z.string().nullish() }).nullish(),
      Message: z
        .object({
          stickerMessage: z.unknown().optional(),
          audioMessage: z
            .object({ PTT: z.boolean().optional(), ptt: z.boolean().optional() })
            .nullish(),
          extendedTextMessage: z
            .object({
              contextInfo: z
                .object({
                  remoteJID: z.string().nullish(),
                  mentionedJID: z.array(personalId).max(4096).optional().catch(undefined),
                })
                .nullish(),
            })
            .nullish(),
        })
        .nullish(),
    })
    .nullish()
    .catch(null),
  hasMedia: z.boolean(),
  media: z.object({ mimetype: z.string().nullish() }).nullish(),
})
const entry = entryFields.and(z.unknown().transform(indicators))
type Entry = z.infer<typeof entry>
function displayName(item?: Entry) {
  if (!item || item.fromMe || item.isGroupStatus) return
  return item._data?.Info?.PushName?.trim().slice(0, 128) || undefined
}
function fallbackName(id: string) {
  const part = id.split('@')[0]
  if (groupId.safeParse(id).success) return 'Group · ' + part.slice(-4)
  return id.endsWith('@lid') ? 'Contact · ' + part.slice(-4) : '+' + part
}
function normalize(item: Entry, chatId: string): Message | null {
  const peer = messagePeer(item)
  const group = groupId.safeParse(chatId).success
  if (
    item.isGroupStatus ||
    (group && item.fromMe && !groupKey(item.id, chatId)?.mine) ||
    (group && groupId.safeParse(item.to).success && item.to !== chatId) ||
    (peer && (group ? peer !== chatId : !personalId.safeParse(peer).success))
  )
    return null
  const participant =
    item.participant || (group ? groupKey(item.id, chatId)?.participant : undefined)
  const sender =
    group && !item.fromMe
      ? displayName(item) ||
        (participant && personalId.safeParse(participant).success
          ? fallbackName(participant)
          : 'Group member')
      : undefined
  const reply = item.replyTo
  const context = item._data?.Message?.extendedTextMessage?.contextInfo
  const remote = context?.remoteJID
  const quoted =
    !item.specialQuote &&
    reply &&
    (!remote || (group ? remote === chatId : personalId.safeParse(remote).success)) &&
    (!reply.participant || personalId.safeParse(reply.participant).success)
      ? reply.hasMedia
        ? 'Attachment'
        : reply.body?.trim() && quoteExcerpt(reply.body)
      : undefined
  const delivery = item.fromMe ? deliveryOf(item) : undefined
  const base = {
    quote: item.specialQuote ?? (quoted ? { text: quoted } : undefined),
    id: item.id,
    chatId,
    sender,
    memberId:
      group && participant && personalId.safeParse(participant).success
        ? address(participant)
        : undefined,
    mentions: group ? context?.mentionedJID?.map(address) : undefined,
    // A group acknowledgement cannot establish what every participant has seen.
    delivery:
      group && delivery && delivery !== 'failed' && delivery !== 'pending'
        ? ('sent' as const)
        : delivery,
    at: item.timestamp * 1000,
    from: item.fromMe ? ('me' as const) : ('them' as const),
  }
  if (item.viewOnce)
    return {
      ...base,
      type: 'attachment',
      viewOnce: true,
      text: 'View once message',
      quote: undefined,
    }
  const body = item.body?.trim()
  if (item.hasMedia) {
    if (item._data?.Message?.stickerMessage)
      return { ...base, type: 'attachment', text: 'Sticker', sticker: true }
    const audio = item._data?.Message?.audioMessage
    if (audio?.PTT || audio?.ptt)
      return { ...base, type: 'attachment', text: 'Voice note', voice: true }
    const kind = item.media?.mimetype?.split('/')[0]
    const label =
      kind === 'image'
        ? 'Photo'
        : kind === 'video'
          ? 'Video'
          : kind === 'audio'
            ? 'Audio'
            : kind === 'application'
              ? 'Document'
              : 'Attachment'
    return { ...base, type: 'attachment', text: body ? label + ' · ' + body : label }
  }
  const key = group ? groupKey(item.id, chatId) : undefined
  const eligible =
    !item.fromMe &&
    !!body &&
    !!item.from &&
    (group
      ? item.from === chatId &&
        key?.mine === false &&
        (!item.participant || address(item.participant) === address(key.participant))
      : incomingId(item.id) === item.from)
  return {
    ...base,
    type: 'text',
    text: body || 'Unsupported message',
    canQuote: (!!body && (!group || groupKey(item.id, chatId)?.mine === item.fromMe)) || undefined,
    receiptEligible: eligible || undefined,
  }
}

const safeSource = z.object({
  _data: z
    .object({
      IsViewOnce: z.literal(false).optional(),
      IsViewOnceV2: z.literal(false).optional(),
      IsViewOnceV2Extension: z.literal(false).optional(),
      Message: z
        .object({
          protocolMessage: z.never().nullish(),
          viewOnceMessage: z.never().nullish(),
          viewOnceMessageV2: z.never().nullish(),
          viewOnceMessageV2Extension: z.never().nullish(),
        })
        .nullish(),
    })
    .nullish(),
})
// GOWS resolves a single message by token. Require the exact serialized ID again.
export async function actionSource(
  call: ReturnType<typeof gateway>,
  chatId: string,
  messageId: string,
) {
  const path =
    'default/chats/' + encodeURIComponent(chatId) + '/messages/' + encodeURIComponent(messageId)
  const raw: unknown = await (await call(path + '?downloadMedia=false')).json()
  const row = entry.parse(raw)
  if (
    row.id !== messageId ||
    row.isGroupStatus ||
    row.viewOnce ||
    !safeSource.safeParse(raw).success
  )
    return
  const message = normalize(row, chatId)
  if (!message) return
  if (message.type === 'attachment') {
    if (photoLoader(call, chatId, raw)) message.canViewPhoto = true
    else message.file = download(call, chatId, raw)?.file
  }
  return { path, message }
}

export type Inbox = ReturnType<typeof createInbox>
export function createInbox(key: string, transport: typeof fetch = fetch) {
  const call = gateway(key, transport)
  async function get(path: string) {
    const response = await call('default/chats/' + path)
    return response.json() as Promise<unknown>
  }
  // Read-only filtered overview. Keep identifier lists in the private request body.
  async function byId(ids: string[]) {
    if (!ids.length) return []
    const response = await call('default/chats/overview', {
      pagination: { limit: ids.length, offset: 0, merge: true },
      filter: { ids },
    })
    const requested = new Set(ids)
    return summary
      .array()
      .parse(await response.json())
      .filter((row) => requested.has(row.id))
  }
  return {
    async overview(
      offset: number,
      scope: InboxScope = 'Personal',
      picture?: (id: string, url?: string | null) => boolean,
      preferences?: Organization,
      archived = false,
    ) {
      const limit = 30
      const revision = preferences?.revision
      const archive = archived ? (preferences?.ids(scope, 'archived') ?? []) : undefined
      const rows = archive
        ? await byId(archive.slice(offset, offset + limit))
        : summary
            .array()
            .parse(await get('overview?limit=' + limit + '&merge=true&offset=' + offset))
      const more = archive ? offset + limit < archive.length : rows.length === limit
      let missingSavedChats = archive && rows.length < archive.slice(offset, offset + limit).length
      if (!archived && !offset && preferences) {
        const missing = preferences
          .ids(scope, 'pinned')
          .filter((id) => !rows.some((row) => row.id === id))
        const extra = await byId(missing).catch(() => [])
        missingSavedChats = extra.length < missing.length
        rows.push(...extra)
      }
      const chats = rows.flatMap(({ id, name, lastMessage, picture: url }) => {
        const group = groupId.safeParse(id).success
        if (group ? scope === 'Personal' : scope === 'Groups' || !personalId.safeParse(id).success)
          return []
        const flags = preferences?.get(id)
        if (!!flags?.archived !== archived) return []
        const parsed = entry.safeParse(lastMessage)
        const last = parsed.success ? normalize(parsed.data, id) : null
        const fallback = !group && last && parsed.success ? displayName(parsed.data) : undefined
        return [
          {
            id,
            preferences: flags,
            kind: group ? 'group' : 'personal',
            name: name?.trim() || fallback || fallbackName(id),
            avatar: null,
            hasPicture: picture?.(id, url),
            last,
          },
        ]
      })
      return overviewSchema.parse({
        chats,
        missingSavedChats: missingSavedChats || undefined,
        organizationRevision: revision,
        next: more ? offset + limit : null,
      })
    },
    async history(
      input: z.infer<typeof personalQuery>,
      includeGroups = false,
      register?: (id: string, loader?: PhotoLoader) => void,
    ) {
      const { chatId, before } = personalQuery.parse(input)
      if (!includeGroups) personalId.parse(chatId)
      const limit = 30
      const [until, skipped] = before?.split(':').map(Number) ?? []
      const filter = before ? '&filter.timestamp.lte=' + until + '&offset=' + skipped : ''
      const raw = z
        .array(z.unknown())
        .parse(
          await get(
            encodeURIComponent(chatId) +
              '/messages?limit=' +
              limit +
              '&downloadMedia=false&merge=true&sortBy=timestamp&sortOrder=desc' +
              filter,
          ),
        )
      const rows = z.array(entry).parse(raw)
      const oldest = rows.at(-1)?.timestamp
      // Count raw rows at the inclusive boundary, including filtered records.
      const count =
        rows.filter((row) => row.timestamp === oldest).length +
        (oldest === until ? (skipped ?? 0) : 0)
      const next = rows.length === limit ? oldest + ':' + count : null
      const messages = rows
        .map((row, i) => {
          const message = normalize(row, chatId)
          if (register) {
            const loader =
              message?.type === 'attachment' && !message.viewOnce
                ? photoLoader(call, chatId, raw[i], (preview) => {
                    message.preview = preview
                  })
                : undefined
            if (!loader && message?.type === 'attachment' && !message.viewOnce) {
              const attachment = download(call, chatId, raw[i])
              if (attachment) message.file = attachment.file
              register(row.id, attachment?.load)
            } else {
              register(row.id, loader)
              if (loader && message?.type === 'attachment') message.canViewPhoto = true
            }
          }
          return message
        })
        .filter((row) => row !== null)
      // Never parse gateway IDs in the browser or expose the quoted participant.
      const group = groupId.safeParse(chatId).success
      const ref = (token: string, media: boolean, author?: string) =>
        createHash('sha256')
          .update(JSON.stringify([chatId, token, media, author]))
          .digest('base64url')
      for (const message of messages) {
        if (message.type === 'attachment' ? message.viewOnce : !message.canQuote) continue
        const key = group ? groupKey(message.id, chatId) : personalKey(message.id)
        if (!key || key.mine !== (message.from === 'me')) continue
        const media = message.type === 'attachment'
        message.originKeys = [ref(key.token, media)]
        if ('participant' in key) message.originKeys.push(ref(key.token, media, key.participant))
      }
      // GOWS returns only the stanza token in replyTo.id. Label the author only
      // when the token and kind identify a unique original on this page.
      for (const message of messages) {
        if (message.quote?.kind || (message.type === 'attachment' && message.viewOnce)) continue
        const reply = rows.find((row) => row.id === message.id)?.replyTo
        if (!reply) continue
        const sources = messages.filter((m) => {
          if (m.id === message.id) return false
          const matchesKind = reply.hasMedia
            ? m.type === 'attachment'
            : m.type === 'text' && m.canQuote
          // Prefer a known view once original even when the reply lacks a media flag.
          if (!matchesKind && !(m.type === 'attachment' && m.viewOnce)) return false
          if (!groupId.safeParse(chatId).success) return m.id.split('_')[2] === reply.id
          const key = groupKey(m.id, chatId)
          return (
            key?.token === reply.id &&
            key.mine === (m.from === 'me') &&
            (!reply.participant || reply.participant === key.participant)
          )
        })
        if (sources.some((m) => m.type === 'attachment' && m.viewOnce)) {
          message.quote = onceReply
        } else if (message.quote && sources.length === 1) {
          message.quote.from = sources[0].from
          if (sources[0].sender) message.quote.sender = sources[0].sender
          if (reply.hasMedia) message.quote.text = quoteExcerpt(sources[0].text)
        }
        if (message.quote && !message.quote.kind)
          message.replyKey = ref(
            reply.id,
            reply.hasMedia,
            group ? reply.participant || undefined : undefined,
          )
      }
      return pageSchema.parse({
        messages: mergeMessages([], messages),
        next,
        earlierUnavailable: next === null,
      })
    },
  }
}
