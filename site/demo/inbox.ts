import { Portrait } from '../Portrait'
import {
  changedMessage,
  fileInfo,
  pinLimit,
  type Chat,
  type Contact,
  type Message,
} from '@sift/shared'
import {
  demoFileLimit,
  demoSessionLimit,
  demoSendLimit,
  type DemoInbox,
} from '../../apps/web/src/demo'
import { scenes } from '../cast'
import logo from '../sift.svg'
import valleySunrise from './photos/valley-sunrise.svg'
import ridgeClouds from './photos/ridge-clouds.svg'
import lakeCabin from './photos/lake-cabin.svg'

const samplePhotos = [
  {
    src: valleySunrise,
    name: 'valley-sunrise.svg',
    caption: '*Morning* light over the valley',
  },
  {
    src: ridgeClouds,
    name: 'ridge-clouds.svg',
    caption: 'Clouds clearing on the ridge',
  },
  {
    src: lakeCabin,
    name: 'lake-cabin.svg',
    caption: 'Cabin ready for the retreat',
  },
] as const

const directory: Contact[] = [
  ...scenes
    .filter((scene) => !scene.group)
    .map((scene, i) => ({
      id: scene.id,
      name: scene.name,
      phone: '555010' + String(10 + i),
    })),
  ...Array.from({ length: 35 }, (_, i) => ({
    id: 'contact-' + String(i + 1),
    name: 'Sample Contact ' + String(i + 1).padStart(2, '0'),
    phone: '555019' + String(10 + i),
  })),
].sort((a, b) => a.name.localeCompare(b.name))

const fillerNotes = [
  'Staging looks steady after the config cleanup.',
  'Double-checked the retry guard on the worker.',
  'Left the staging log note in the release doc.',
  'The queue drained cleanly after the restart.',
  'Confirmed the health endpoint returned 200.',
  'Pushed the small spacing fix for narrow screens.',
  'Pinned the container digest before running CI.',
  'Verified the dark palette contrast on mobile.',
]

function buildRichardHistory(now: number, media: Map<string, string>): Message[] {
  const base = now - 95 * 60000
  const messages: Message[] = []
  for (let i = 0; i < 62; i++) {
    const id = i === 12 ? 'richard-plan' : 'richard-old-' + i
    const text =
      i === 12
        ? 'Original rollback plan: tag the release *before* pushing.'
        : fillerNotes[i % fillerNotes.length] + ' (#' + (i + 1) + ')'
    messages.push({
      id,
      chatId: 'richard',
      text,
      type: 'text',
      from: i % 3 === 0 ? 'me' : 'them',
      at: base + i * 60000,
      canReact: true,
      canQuote: true,
    })
  }
  const photoStart = now - 16 * 60000
  samplePhotos.forEach((photo, i) => {
    const id = 'richard-photo-' + i
    media.set(id, photo.src)
    messages.push({
      id,
      chatId: 'richard',
      type: 'attachment',
      text: 'Photo · ' + photo.caption,
      file: { name: photo.name, size: 1024, mime: 'image/svg+xml' },
      from: 'them',
      at: photoStart + i * 15000,
      canReact: true,
      canQuote: true,
    })
  })
  messages.push(
    {
      id: 'richard-checklist',
      chatId: 'richard',
      type: 'text',
      text: 'Deploy notes:\n- *Backup* state first\n- Check _private_ gateway\n- Avoid ~manual retries~\n- Run `npm run build`\n> Keep WAHA private.',
      from: 'them',
      at: now - 12 * 60000,
      canReact: true,
      canQuote: true,
    },
    {
      id: 'richard-quote',
      chatId: 'richard',
      type: 'text',
      text: 'Can you confirm we followed this plan?',
      from: 'them',
      at: now - 9 * 60000,
      canReact: true,
      canQuote: true,
      quote: {
        id: 'richard-plan',
        from: 'them',
        text: 'Original rollback plan: tag the release *before* pushing.',
      },
      replyKey: 'richard-plan',
    },
  )
  return messages
}

function reply(id: string, text: string, turn: number) {
  const lines = scenes.find((s) => s.id === id)?.replies ?? [
    'Sounds good!',
    'Thanks for checking in.',
    'Let me know when you are ready.',
  ]
  const next = lines[turn % lines.length]
  if (/\b(when|what time)\b/i.test(text)) return 'At three. In the garage.'
  if (/\b(logo|design|orange)\b/i.test(text) && id === 'erlich')
    return 'Bigger. And put it on a hoodie.'
  if (/\b(deploy|rollback|production|server|build)\b/i.test(text) && id === 'richard')
    return 'I rolled it back. Can you refresh?'
  if (/\b(hi|hello|hey|hiya)\b/i.test(text)) return 'Hey! ' + next
  if (/\b(thanks?|thank you)\b/i.test(text)) return 'Anytime!'
  if (/\b(bye|goodnight|see you)\b/i.test(text)) return 'See you at the demo.'
  return next
}

export function createInbox(): DemoInbox & { dispose: () => void } {
  const now = Date.now()
  const media = new Map<string, string>()
  const rows = scenes.map(({ id, name, minutes, lines, group, unread = 0 }, avatar) => {
    const recent: Message[] = lines.map((text, i) => ({
      id: id + '-' + i,
      chatId: id,
      text,
      type: 'text',
      from: 'them',
      sender: group?.[i % group.length],
      at: now - (minutes + lines.length - 1 - i) * 60000,
      canReact: true,
      canQuote: true,
      newInSift: i >= lines.length - unread,
    }))
    const messages = id === 'richard' ? [...buildRichardHistory(now, media), ...recent] : recent
    const chat: Chat = {
      id,
      name,
      kind: group ? 'group' : 'personal',
      avatar,
      last: messages.at(-1)!,
      unread,
    }
    return { chat, messages, unseen: new Set(messages.filter((m) => m.newInSift).map((m) => m.id)) }
  })
  const timers = new Map<string, number>()
  const turns = new Map<string, number>()
  let update: Parameters<DemoInbox['subscribe']>[0] | undefined
  let sent = 0
  let bytes = 0
  function checkFile(size: number) {
    if (size > demoFileLimit) return 'Choose a file up to 5 MiB.'
    if (bytes + size > demoSessionLimit)
      return 'This demo holds 25 MiB of files and voice notes. Reset to start again.'
  }
  function row(id: string) {
    const found = rows.find((r) => r.chat.id === id)
    if (!found) throw new Error('Unknown demo chat')
    return found
  }
  function list() {
    return rows
      .map(({ chat }) => ({ ...chat }))
      .sort(
        (a, b) =>
          Number(!!b.preferences?.pinned) - Number(!!a.preferences?.pinned) ||
          (b.last?.at ?? 0) - (a.last?.at ?? 0),
      )
  }
  function append(message: Message) {
    const entry = row(message.chatId)
    entry.messages.push(message)
    entry.chat.last = message
    if (message.from === 'them') {
      message.newInSift = true
      entry.unseen.add(message.id)
      entry.chat.unread = entry.unseen.size
    }
    update?.(list())
  }
  function post(message: Message) {
    if (sent >= demoSendLimit) throw new Error('Demo limit reached')
    sent++
    const { chatId, text } = message
    window.clearTimeout(timers.get(chatId))
    const answer =
      message.type === 'attachment'
        ? message.voice
          ? 'Got your voice note 🎙️'
          : 'Got the file. I’ll take a look.'
        : reply(chatId, text, turns.get(chatId) ?? 0)
    timers.set(
      chatId,
      window.setTimeout(() => {
        timers.delete(chatId)
        const turn = turns.get(chatId) ?? 0
        turns.set(chatId, turn + 1)
        const group = scenes.find((s) => s.id === chatId)?.group
        append({
          type: 'text',
          chatId,
          id: crypto.randomUUID(),
          at: Date.now(),
          from: 'them',
          sender: group?.[turn % group.length],
          text: answer,
          canQuote: true,
          canReact: true,
        })
      }, 1100),
    )
    append(message)
    return message
  }
  return {
    logo,
    Portrait,
    checkFile,
    chats: async () => list(),
    contacts: async (offset) => {
      const pageSize = 15
      const contacts = directory.slice(offset, offset + pageSize)
      return {
        contacts,
        next: offset + pageSize < directory.length ? offset + pageSize : null,
      }
    },
    openContact: async (contactId) => {
      const existing = rows.find((r) => r.chat.id === contactId)
      if (existing) return { ...existing.chat }
      const person = directory.find((c) => c.id === contactId)
      if (!person) throw new Error('Unknown demo contact')
      const chat: Chat = {
        id: person.id,
        name: person.name,
        kind: 'personal',
        avatar:
          Math.abs(person.name.charCodeAt(0) + person.name.charCodeAt(person.name.length - 1)) % 7,
        last: null,
      }
      rows.push({ chat, messages: [], unseen: new Set() })
      update?.(list())
      return { ...chat }
    },
    history: async (id, before) => {
      const { messages } = row(id)
      const end = before ? messages.findIndex((m) => m.id === before) : messages.length
      const chunk = messages.slice(Math.max(0, end - 24), end)
      return { messages: chunk, next: end > 24 ? chunk[0].id : null, earlierUnavailable: false }
    },
    read: async (id, ids) => {
      const { chat, unseen, messages } = row(id)
      for (const key of ids) unseen.delete(key)
      for (const m of messages) if (!unseen.has(m.id)) delete m.newInSift
      chat.unread = unseen.size
      return { ...chat }
    },
    send(request, quote, attachment) {
      const fields = {
        ...request,
        id: crypto.randomUUID(),
        at: Date.now(),
        from: 'me' as const,
        canQuote: true as const,
        canReact: true as const,
        quote,
      }
      if (!attachment) return post({ ...fields, type: 'text' })
      const { file, voice } = attachment
      const error = checkFile(file.size)
      if (error) throw new Error(error)
      const mime = voice ? file.type : fileInfo(file.name)!.mime
      media.set(fields.id, URL.createObjectURL(file.slice(0, file.size, mime)))
      bytes += file.size
      return post({
        ...fields,
        type: 'attachment',
        voice,
        file: { name: file.name, size: file.size, mime },
      })
    },
    organize(id, setting) {
      const { chat } = row(id)
      const p = { ...(chat.preferences ?? { pinned: false, muted: false, archived: false }) }
      if (
        setting === 'pinned' &&
        !p.pinned &&
        rows.filter((r) => r.chat.preferences?.pinned).length >= pinLimit
      )
        throw 422
      p[setting] = !p[setting]
      if (p.archived) p.pinned = false
      chat.preferences = p
      update?.(list())
    },
    action(request) {
      const { chat, messages } = row(request.chatId)
      const i = messages.findIndex((m) => m.id === request.messageId)
      const original = messages[i]
      if (!original || original.deleted || original.text !== request.expected) throw 409
      if (request.action === 'forward') {
        if (sent >= demoSendLimit) throw 422
        const id = crypto.randomUUID()
        const clip = media.get(original.id)
        if (clip) media.set(id, clip)
        post({
          ...original,
          id,
          chatId: request.destination,
          at: Date.now(),
          from: 'me',
          sender: undefined,
          quote: undefined,
          myReaction: undefined,
          newInSift: false,
          operationId: request.operationId,
        })
        return
      }
      messages[i] = changedMessage(original, request.action === 'edit' ? request.text : undefined)
      if (request.action === 'delete') {
        const url = media.get(original.id)
        media.delete(original.id)
        if (url && url.startsWith('blob:') && ![...media.values()].includes(url)) {
          URL.revokeObjectURL(url)
          if (original.type === 'attachment') bytes -= original.file?.size ?? 0
        }
        if (chat.last?.id === original.id) {
          window.clearTimeout(timers.get(chat.id))
          timers.delete(chat.id)
        }
      }
      chat.last = messages.at(-1)!
      update?.(list())
    },
    react(message, reaction) {
      const target = row(message.chatId).messages.find((m) => m.id === message.id)
      if (target) target.myReaction = reaction || undefined
    },
    typing: (id) => timers.has(id),
    media: (id) => media.get(id),
    full: () => sent >= demoSendLimit,
    subscribe(listener) {
      update = listener
      return () => {
        update = undefined
      }
    },
    dispose() {
      for (const timer of timers.values()) window.clearTimeout(timer)
      for (const url of new Set(media.values())) {
        if (url.startsWith('blob:')) URL.revokeObjectURL(url)
      }
      timers.clear()
      media.clear()
      rows.length = 0
    },
  }
}
