import type { Message } from '@sift/shared'
import type { DemoInbox } from '../../apps/web/src/demo'
import { fixtures } from '../../packages/whatsapp-adapter/src/fixtures'
import logo from '../sift.svg'
import alpine from '../../apps/web/public/lake.svg'
import beach from '../../apps/web/public/beach.jpg'

const scripts: Record<string, string[]> = {
  'maya@demo': [
    'I put a print aside for you. Want the blue one or the orange one?',
    'I’ll bring it to the studio tomorrow.',
    'We should sketch by the lake again. Sunday?',
  ],
  'arjun@demo': [
    'I found a tiny noodle place by the station.',
    'How about seven? I’ll grab a table.',
    'I’m saving room for mango ice cream.',
  ],
  'sofia@demo': [
    'Start with track three. It feels like summer.',
    'I made the whole thing on the train home.',
    'What would you add to it?',
  ],
  'noah@demo': [
    'Meet by the big clock?',
    'I’ll bring the tickets.',
    'I’m in the front row, just left of the aisle.',
  ],
  'isha@demo': [
    'I’ve been meaning to try the new bakery.',
    'Want to split a cinnamon roll?',
    'They open at nine.',
  ],
  'eli@demo': [
    'He went straight for the waves 🐾',
    'Took me ten minutes to get him out!',
    'Come along for his next walk?',
  ],
  'lena@demo': [
    'That last chapter took me by surprise.',
    'What should I read next?',
    'I’ll look for it at the library.',
  ],
  'adam@demo': [
    'I’ll bring a picnic blanket.',
    'Let’s get there before the park fills up.',
    'See you by the fountain!',
  ],
  'zoe@demo': [
    'Have you packed yet?',
    'Leave space for a souvenir!',
    'Send me a postcard when you get there.',
  ],
  'coffee@g': [
    'I can bring the grinder ☕',
    'Count me in. Who’s bringing milk?',
    'I’ve got oat milk!',
  ],
  'studio@g': [
    'Can we check the reds in daylight?',
    'I’ll lay them out by the window.',
    'The paper samples are on the desk.',
  ],
}

function reply(id: string, text: string, turn: number) {
  const lines = scripts[id] ?? ['Tell me more!']
  const next = lines[turn % lines.length]
  if (/\b(blue|orange)\b/i.test(text) && id === 'maya@demo')
    return /blue/i.test(text)
      ? 'Blue it is! It looks just like the lake.'
      : 'Orange it is! I love that sunset.'
  if (/\b(coffee|café|cafe)\b/i.test(text))
    return 'Coffee sounds great. How about the café by the station?'
  if (/\b(what time|when)\b/i.test(text))
    return id === 'coffee@g' ? 'Sunday at ten ☕' : 'Does six tomorrow work for you?'
  if (/\b(no|can’t|cannot|cancel)\b/i.test(text)) return 'No worries. Let’s try another day.'
  if (/\b(hi|hello|hey|hiya)\b/i.test(text)) return 'Hey! 👋 ' + next
  if (/\b(bye|goodnight|see you)\b/i.test(text)) return 'Talk soon 👋'
  if (/\b(thanks?|thank you)\b/i.test(text)) return 'Of course! 😊'
  if (/\b(how are you|how’s it going)\b/i.test(text)) return 'Doing well! ' + next
  return next
}

export function createInbox(): DemoInbox & { dispose: () => void } {
  const rows = fixtures(Date.now())
  // Replace the mock's 300-message pagination stress case with a small group conversation.
  const club = row('coffee@g')
  const discussion = [
    ['Mira', 'The café is closed for the weekend.'],
    ['Jay', 'How about a picnic in the park?'],
    ['Sofia', 'I’ll bring the beans.'],
    ['Jay', 'Count me in!'],
    ['Mira', 'Sunday at ten?'],
  ]
  club.messages = discussion.map(([sender, text], i) => ({
    id: 'picnic-' + i,
    chatId: club.chat.id,
    type: 'text',
    from: 'them',
    sender,
    text,
    at: Date.now() - (discussion.length - i) * 60000,
  }))
  club.chat.last = club.messages.at(-1)!
  club.unseen = new Set(club.messages.slice(1).map((m) => m.id))
  club.chat.unread = club.unseen.size
  const clips = new Map<string, string>()
  const timers = new Map<string, number>()
  const turns = new Map<string, number>()
  let update: Parameters<DemoInbox['subscribe']>[0] | undefined
  let sent = 0
  function row(id: string) {
    const found = rows.find((r) => r.chat.id === id)
    if (!found) throw new Error('Unknown demo chat')
    return found
  }
  function list() {
    return rows
      .map(({ chat }) => ({ ...chat }))
      .sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0))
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
  for (const { messages, unseen } of rows) {
    for (const m of messages) {
      if (unseen.has(m.id)) m.newInSift = true
      m.canReact = true
      m.canQuote = true
    }
  }
  return {
    assets: { logo, alpine, beach },
    chats: async () => list(),
    history: async (id, before) => {
      const { messages } = row(id)
      const end = before ? messages.findIndex((m) => m.id === before) : messages.length
      const chunk = messages.slice(Math.max(0, end - 24), end)
      return { messages: chunk, next: end > 24 ? chunk[0].id : null, earlierUnavailable: false }
    },
    read: async (id, ids) => {
      const { chat, unseen } = row(id)
      for (const key of ids) unseen.delete(key)
      for (const m of row(id).messages) if (!unseen.has(m.id)) delete m.newInSift
      chat.unread = unseen.size
      return { ...chat }
    },
    send({ chatId, text, operationId }, quote, voice) {
      if (sent >= 50) throw new Error('Demo limit reached')
      const fields = {
        id: crypto.randomUUID(),
        chatId,
        operationId,
        at: Date.now(),
        from: 'me' as const,
        text,
        canQuote: true as const,
        canReact: true as const,
        quote,
      }
      const message: Message = voice
        ? { ...fields, type: 'attachment', voice: true }
        : { ...fields, type: 'text' }
      if (voice) clips.set(message.id, URL.createObjectURL(voice))
      sent++
      window.clearTimeout(timers.get(chatId))
      const answer = voice ? 'Got your voice note 🎙️' : reply(chatId, text, turns.get(chatId) ?? 0)
      timers.set(
        chatId,
        window.setTimeout(() => {
          timers.delete(chatId)
          const turn = turns.get(chatId) ?? 0
          turns.set(chatId, turn + 1)
          const sender =
            row(chatId).chat.kind === 'group' ? ['Mira', 'Jay', 'Sofia'][turn % 3] : undefined
          append({
            type: 'text',
            chatId,
            id: crypto.randomUUID(),
            at: Date.now(),
            from: 'them',
            sender,
            text: answer,
            canQuote: true,
            canReact: true,
          })
        }, 1100),
      )
      append(message)
      return message
    },
    react(message, reaction) {
      const { messages } = row(message.chatId)
      const target = messages.find((m) => m.id === message.id)
      if (target) target.myReaction = reaction || undefined
    },
    typing: (id) => timers.has(id),
    audio: (id) => clips.get(id),
    full: () => sent >= 50,
    subscribe(listener) {
      update = listener
      return () => {
        update = undefined
      }
    },
    dispose() {
      for (const timer of timers.values()) window.clearTimeout(timer)
      for (const url of clips.values()) URL.revokeObjectURL(url)
      timers.clear()
      clips.clear()
      rows.length = 0
    },
  }
}
