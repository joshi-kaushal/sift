import { z } from 'zod'
import { captionLimit } from './uploads.js'
export * from './uploads.js'

const id = z.string().min(1).max(256)
export const personalId = z.string().regex(/^[0-9]{1,32}@(lid|c\.us|s\.whatsapp\.net)$/)
export const groupId = z.string().regex(/^\d{1,32}(?:-\d{1,32})?@g\.us$/)
const destination = z.union([personalId, groupId])
export const pinLimit = 10
export const chatPreferences = z.strictObject({
  pinned: z.boolean(),
  archived: z.boolean(),
  muted: z.boolean(),
})
export type ChatPreferences = z.infer<typeof chatPreferences>
export const organizeRequest = z.strictObject({
  chatId: destination,
  setting: chatPreferences.keyof(),
  enabled: z.boolean(),
})
export type OrganizeRequest = z.infer<typeof organizeRequest>
export const savedChat = chatPreferences.extend({ chatId: destination })
const memberSchema = z.object({
  id: personalId,
  lid: personalId.optional(),
  name: z.string().min(1).max(128).optional(),
  role: z.enum(['Owner', 'Admin', 'Member']),
  me: z.boolean(),
})
export type GroupMember = z.infer<typeof memberSchema>
export const groupQuery = z.strictObject({ chatId: groupId })
export const groupInfoSchema = z.object({
  id: groupId,
  name: z.string().max(256),
  description: z.string().max(4096),
  members: memberSchema.array().max(4096),
  adminsOnly: z.boolean(),
  canPost: z.boolean(),
})
export type GroupInfo = z.infer<typeof groupInfoSchema>
export const mentionLimit = 20
export function mentionToken(id: string) {
  return '@' + id.split('@')[0]
}
export function containsMention(text: string, id: string) {
  return text.split(/[^@0-9\p{L}_]+/u).includes(mentionToken(id))
}
export const readSettings = z.strictObject({ personal: z.boolean(), group: z.boolean() })
export type ReadSettings = z.infer<typeof readSettings>
export const notificationSettings = z.strictObject({
  personal: z.boolean(),
  group: z.boolean(),
  preview: z.boolean(),
})
export type NotificationSettings = z.infer<typeof notificationSettings>
export const notificationStatus = notificationSettings.extend({
  publicKey: z
    .string()
    .regex(/^[\w-]{87}$/)
    .nullable(),
  failed: z.boolean(),
})
export const notificationRequest = notificationSettings.extend({
  subscription: z
    .strictObject({
      endpoint: z.string().max(2048),
      keys: z.strictObject({
        p256dh: z.string().regex(/^[\w-]{87}$/),
        auth: z.string().regex(/^[\w-]{22}$/),
      }),
    })
    .optional(),
})
export type NotificationRequest = z.infer<typeof notificationRequest>
export const readChange = z.strictObject({
  kind: z.enum(['personal', 'group']),
  enabled: z.boolean(),
})
export type ReadChange = z.infer<typeof readChange>
export const linkSchema = z.object({
  state: z.enum(['unlinked', 'starting', 'scan', 'connected', 'failed', 'attention', 'stopped']),
  reads: readSettings.optional(),
})
export type LinkState = z.infer<typeof linkSchema>['state']
export const phoneLinkSchema = z.strictObject({
  phoneNumber: z.string().regex(/^[1-9][0-9]{6,14}$/),
  spareAccount: z.literal(true),
})
export const phoneCodeSchema = z.strictObject({
  code: z
    .string()
    .regex(/^[A-Z0-9]{4}-?[A-Z0-9]{4}$/i)
    .transform((value) => value.replace('-', '').toUpperCase()),
})
export const ownerSchema = z.object({
  setup: z.boolean(),
  signedIn: z.boolean(),
  totp: z.boolean().optional(),
  trusted: z.literal(true).optional(),
})
export const trustLifetime = 90 * 24 * 60 * 60 * 1000
export const revokeBrowser = z.strictObject({ id: z.uuid() })
const browser = revokeBrowser.extend({ expiresAt: z.int().positive() })
export const browserList = z.array(browser.extend({ current: z.boolean() })).max(16)
export type BrowserList = z.infer<typeof browserList>
export const trustedSnapshot = z
  .array(browser.extend({ hash: z.string().regex(/^[a-f0-9]{64}$/) }))
  .max(16)
export type TrustedRecord = z.infer<typeof trustedSnapshot>[number]
export const loginSchema = z.strictObject({
  trust: z.literal(true).optional(),
  passphrase: z.string().min(14).max(256),
  code: z.string().max(96).optional(),
  otp: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
})
export const connectionSchema = z.object({ mode: z.literal('mock'), status: z.literal('ready') })
export const textSchema = z.string().trim().min(1).max(4096)
export const sendSchema = z.strictObject({ chatId: id, operationId: z.uuid(), text: textSchema })
export type Send = z.infer<typeof sendSchema>
export const deliverySchema = z.enum(['pending', 'sent', 'delivered', 'read', 'played', 'failed'])
export type Delivery = z.infer<typeof deliverySchema>

const previewSchema = z.object({
  jpeg: z.base64().max(43692),
  width: z.number().int().positive().max(512),
  height: z.number().int().positive().max(512),
})
export type PhotoPreview = z.infer<typeof previewSchema>
const quoteSchema = z.object({
  id: id.optional(),
  kind: z.enum(['status', 'viewOnce']).optional(),
  text: z.string().min(1).max(240),
  from: z.enum(['me', 'them']).optional(),
  sender: z.string().min(1).max(128).optional(),
})
export type Quote = z.infer<typeof quoteSchema>
export type QuoteDraft = Quote & { id: string; from: 'me' | 'them' }
export function quoteExcerpt(text: string) {
  const line = text.trim().replace(/\s+/g, ' ')
  return line.length <= 240 ? line : line.slice(0, 239).replace(/[\uD800-\uDBFF]$/, '') + '…'
}

const base = z.object({
  id,
  chatId: id,
  at: z.number().int().nonnegative(),
  from: z.enum(['me', 'them']),
  sender: z.string().optional(),
  memberId: personalId.optional(),
  mentions: personalId.array().max(4096).optional(),
  groupReactions: z
    .array(z.object({ actor: personalId, emoji: z.string().min(1).max(32) }))
    .max(4096)
    .optional(),
  delivery: deliverySchema.optional(),
  reaction: z.string().min(1).max(32).optional(),
  myReaction: z.string().min(1).max(32).optional(),
  canReact: z.literal(true).optional(),
  edited: z.literal(true).optional(),
  deleted: z.literal(true).optional(),
  canQuote: z.literal(true).optional(),
  quote: quoteSchema.optional(),
  // Equality hints for navigation only. Never a grant for any message action.
  originKeys: z.array(id).max(2).optional(),
  replyKey: id.optional(),
  newInSift: z.boolean().optional(),
  receiptEligible: z.boolean().optional(),
  operationId: z.uuid().optional(),
})
export const messageSchema = z.discriminatedUnion('type', [
  base.extend({
    type: z.literal('text'),
    text: z.string().min(1),
  }),
  base.extend({
    type: z.literal('attachment'),
    viewOnce: z.literal(true).optional(),
    voice: z.literal(true).optional(),
    sticker: z.literal(true).optional(),
    text: z.string(),
    art: z.enum(['alpine', 'beach']).optional(),
    file: z
      .strictObject({
        name: z.string().min(1).max(180),
        size: z.number().int().positive(),
        mime: z.string().min(1).max(128),
      })
      .optional(),
    canViewPhoto: z.literal(true).optional(),
    preview: previewSchema.optional(),
  }),
])
export type Message = z.infer<typeof messageSchema>
export const chatSchema = z.object({
  id,
  name: z.string().min(1),
  kind: z.enum(['personal', 'group']),
  avatar: z.number().int().nonnegative().nullable(),
  hasPicture: z.boolean().optional(),
  preferences: chatPreferences.optional(),
  unread: z.number().int().nonnegative().optional(),
  newInSift: z.number().int().positive().optional(),
  last: messageSchema.nullable(),
})
export type Chat = z.infer<typeof chatSchema>
export const chatsSchema = chatSchema.array()
export const contactSchema = z.strictObject({
  id: personalId,
  name: z.string().trim().min(1).max(256),
  phone: z
    .string()
    .regex(/^\+\d{1,32}$/)
    .optional(),
})
export type Contact = z.infer<typeof contactSchema>
export const contactsPage = z.strictObject({
  contacts: contactSchema.array().max(200),
  next: z.number().int().positive().nullable(),
})
export const contactChoice = z.strictObject({ id: personalId })
export const chosenContact = contactChoice.extend({ preferences: chatPreferences.optional() })
export const inboxScope = z.enum(['Personal', 'All', 'Groups'])
export type InboxScope = z.infer<typeof inboxScope>
export const pictureQuery = z.strictObject({ chatId: z.union([personalId, groupId]) })
export const photoQuery = z.strictObject({ chatId: destination, messageId: id })
export const reactions = [
  '👍',
  '❤️',
  '😂',
  '😮',
  '😢',
  '🙏',
  '🔥',
  '🎉',
  '😍',
  '👏',
  '🙌',
  '😅',
] as const
export const reactionQuery = photoQuery.extend({
  reaction: z.union([z.enum(reactions), z.literal('')]),
  operationId: z.uuid(),
})
export type ReactionRequest = z.infer<typeof reactionQuery>
export const reactionResult = z.object({ ok: z.literal(true) })
const actionTarget = photoQuery.extend({
  operationId: z.uuid(),
  expected: z.string().min(1).max(4096),
})
export const messageAction = z.discriminatedUnion('action', [
  actionTarget.extend({ action: z.literal('edit'), text: textSchema }),
  actionTarget.extend({ action: z.literal('delete') }),
  actionTarget.extend({ action: z.literal('forward'), destination }),
])
export type MessageAction = z.infer<typeof messageAction>
export const actionResult = z.strictObject({ ok: z.literal(true) })
export function editDeadline(message: Message) {
  return message.at + 15 * 60_000
}

export function messageOptions(message: Message) {
  const available =
    !!message.canReact &&
    !(message.type === 'attachment' && message.viewOnce) &&
    !message.deleted &&
    message.delivery !== 'failed' &&
    message.delivery !== 'pending' &&
    message.text.length > 0 &&
    message.text.length <= 4096
  const own = available && message.from === 'me'
  const text = message.type === 'text' && message.text !== 'Unsupported message'
  return {
    edit: own && text && !message.mentions?.length,
    delete: own,
    forward:
      available &&
      (text || (message.type === 'attachment' && !!(message.canViewPhoto || message.file))),
  }
}
export function changedMessage(message: Message, text?: string): Message {
  if (text !== undefined && message.type === 'text' && !message.deleted)
    return { ...message, text, edited: true }
  return {
    id: message.id,
    chatId: message.chatId,
    at: message.at,
    from: message.from,
    sender: message.sender,
    type: 'text',
    text: 'Message deleted',
    deleted: true,
  }
}
const linkedSend = sendSchema.extend({
  chatId: destination,
  replyTo: id.optional(),
})
export const replySchema = linkedSend
  .extend({
    mentions: personalId.array().min(1).max(mentionLimit).optional(),
  })
  .refine(
    ({ chatId, text, mentions }) =>
      !mentions ||
      (groupId.safeParse(chatId).success &&
        new Set(mentions).size === mentions.length &&
        mentions.every((member) => containsMention(text, member))),
  )
export type ReplyRequest = z.infer<typeof replySchema>
export const attachmentRequest = linkedSend.omit({ text: true }).extend({
  caption: z.string().trim().max(captionLimit),
  name: z.string().min(1).max(180),
  voice: z.literal(true).optional(),
})
export type AttachmentRequest = z.infer<typeof attachmentRequest>
const arrivalSequence = z.number().int().positive()
export const viewedSchema = z
  .strictObject({
    chatId: z.union([personalId, groupId]),
    latest: id,
    ids: z.array(id).max(30),
    through: arrivalSequence.optional(),
    receipts: z.boolean(),
  })
  .refine(({ ids, through, receipts }) => ids.length > 0 || (!!through && !receipts))
  .refine(({ ids }) => new Set(ids).size === ids.length)
export type Viewed = z.infer<typeof viewedSchema>
const countsSchema = z.object({
  personal: z.number().int().nonnegative(),
  group: z.number().int().nonnegative(),
})
export type ChatCounts = z.infer<typeof countsSchema>
export const organizeResult = z.object({ preferences: chatPreferences, counts: countsSchema })
export const viewResultSchema = z.object({
  remaining: z.number().int().nonnegative(),
  counts: countsSchema.optional(),
})
export const overviewSchema = z.object({
  missingSavedChats: z.literal(true).optional(),
  organizationRevision: z.number().int().nonnegative().optional(),
  counts: countsSchema.optional(),
  chats: chatsSchema,
  next: z.number().int().nonnegative().nullable(),
})
export const personalQuery = z.strictObject({
  chatId: z.union([personalId, groupId]),
  before: z
    .string()
    .regex(/^\d{1,10}:\d{1,7}$/)
    .optional(),
})
export const querySchema = z.strictObject({
  before: id.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(12),
})
export const pageSchema = z.object({
  messages: messageSchema.array(),
  arrivals: z.object({ count: z.number().int().positive(), through: arrivalSequence }).optional(),
  next: id.nullable(),
  earlierUnavailable: z.boolean(),
})
export type Page = z.infer<typeof pageSchema>
export const searchQuery = z.strictObject({
  term: z.string().trim().min(1).max(128),
  pages: personalQuery.array().min(1).max(3),
})
export const searchPage = z.object({
  hits: z.array(z.object({ id, at: z.number().int().nonnegative(), text: z.string() })),
  next: id.nullable(),
})
export function searchMessages(page: Page, term: string) {
  const keyword = term.trim().toLowerCase()
  const hits = page.messages.flatMap(({ id, text, at, deleted }) => {
    const index = text.toLowerCase().indexOf(keyword)
    if (deleted || index < 0) return []
    const start = Math.max(0, index - 36)
    const end = index + keyword.length + 64
    return [
      {
        id,
        at,
        text: (start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : ''),
      },
    ]
  })
  return { hits, next: page.next }
}
export const readSchema = z.strictObject({ ids: z.array(id).min(1).max(100) })

// Each merge concerns one linked account and one thread.
export function mergeMessages(current: Message[], updates: Message[]) {
  const byId = new Map(current.map((item) => [item.id, item]))
  for (const item of updates) byId.set(item.id, item)
  return [...byId.values()].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}
