import { createContext } from 'react'
import type { Chat, Message, QuoteDraft, Send } from '@sift/shared'
import type { api } from './api'

// Only the standalone site's entry point provides a browser-only inbox.
export type DemoInbox = Pick<typeof api, 'chats' | 'read' | 'history'> & {
  assets: Record<'logo' | 'alpine' | 'beach', string>
  send: (request: Send, quote?: QuoteDraft, voice?: File) => Message
  react: (message: Message, reaction: string) => void
  audio: (id: string) => string | undefined
  typing: (chatId: string) => boolean
  full: () => boolean
  subscribe: (update: (items: Chat[]) => void) => () => void
}
export const Demo = createContext<DemoInbox | null>(null)
