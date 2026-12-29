import { createContext, type ComponentType } from 'react'
import type {
  Chat,
  Contact,
  Message,
  QuoteDraft,
  Send,
  MessageAction,
  ChatPreferences,
} from '@sift/shared'
import type { HistoryLoader } from './format'

export const demoFileLimit = 5 * 1024 * 1024
export const demoSessionLimit = 5 * demoFileLimit
export const demoSendLimit = 50
// Only the standalone site's entry point provides a browser-only inbox.
export type DemoInbox = {
  chats: () => Promise<Chat[]>
  read: (id: string, ids: string[]) => Promise<Chat>
  history: HistoryLoader
  contacts?: (offset: number) => Promise<{ contacts: Contact[]; next: number | null }>
  openContact?: (id: string) => Promise<Chat>
  Portrait: ComponentType<{ i: number; className?: string }>
  logo: string
  send: (request: Send, quote?: QuoteDraft, attachment?: { file: File; voice?: true }) => Message
  organize: (chatId: string, setting: keyof ChatPreferences) => void
  action: (request: MessageAction) => void
  react: (message: Message, reaction: string) => void
  media: (id: string) => string | undefined
  checkFile: (size: number) => string | undefined
  typing: (chatId: string) => boolean
  full: () => boolean
  subscribe: (update: (items: Chat[]) => void) => () => void
}
export const Demo = createContext<DemoInbox | null>(null)
