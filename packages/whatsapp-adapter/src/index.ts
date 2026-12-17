import type { Chat, Message, Page, Send } from '@sift/shared'
import { fixtures } from './fixtures.js'
export { createDevice, type Device } from './device.js'
export { prepareUpload } from './upload.js'
export { createInbox, type Inbox } from './inbox.js'
export { createContacts, type Contacts } from './contacts.js'
export type { PhotoLoader } from './photo.js'
export { createLive, personalChange, type Live } from './live.js'

export interface WhatsAppAdapter {
  chats(): Promise<Chat[]>
  history(chatId: string, limit: number, before?: string): Promise<Page>
  send(input: Send): Promise<Message>
  read(chatId: string, ids: string[]): Promise<Chat>
}
export class MissingResource extends Error {}
export class ConflictingSend extends Error {}

export function mockAdapter(clock = Date.now): WhatsAppAdapter {
  const threads = fixtures(clock())
  const sent = new Map<string, Message>()
  function thread(id: string) {
    const found = threads.find((t) => t.chat.id === id)
    if (!found) throw new MissingResource()
    return found
  }
  return {
    async chats() {
      return threads.map((t) => t.chat).sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0))
    },
    async history(chatId, limit, before) {
      const { messages } = thread(chatId)
      const end =
        before === undefined ? messages.length : messages.findIndex((m) => m.id === before)
      if (end < 0) throw new MissingResource()
      const start = Math.max(0, end - limit)
      return {
        messages: messages.slice(start, end),
        next: start ? messages[start].id : null,
        earlierUnavailable: start === 0 && chatId === 'maya@demo',
      }
    },
    async send({ chatId, operationId, text }) {
      const existing = sent.get(operationId)
      if (existing) {
        if (existing.chatId !== chatId || existing.text !== text) throw new ConflictingSend()
        return existing
      }
      const { chat, messages } = thread(chatId)
      const message: Message = {
        chatId,
        id: 'mock:' + operationId,
        operationId,
        at: Math.max(clock(), (chat.last?.at ?? 0) + 1),
        from: 'me',
        type: 'text',
        text,
      }
      sent.set(operationId, message)
      chat.last = message
      messages.push(message)
      return message
    },
    async read(chatId, ids) {
      const { chat, unseen } = thread(chatId)
      for (const id of ids) unseen.delete(id)
      if (chat.unread !== undefined) chat.unread = unseen.size
      return chat
    },
  }
}
