import { useCallback, useState } from 'react'
import type { Pending } from './ChatList'
import {
  containsMention,
  messageSchema,
  type Message,
  type ReplyRequest,
  type QuoteDraft,
} from '@sift/shared'
import { linkRequest } from './linkRequest'
import { Rejected } from './format'

export async function sendReply(input: ReplyRequest) {
  try {
    const result = messageSchema.parse(await (await linkRequest('text', input)).json())
    if (
      result.type !== 'text' ||
      result.chatId !== input.chatId ||
      result.from !== 'me' ||
      result.operationId !== input.operationId
    )
      throw Error()
    return result
  } catch (error) {
    if (typeof error === 'number' && error >= 400 && error < 500) throw new Rejected()
    throw error
  }
}

export function useReplies() {
  const [drafts, draft] = useState<Record<string, string>>({})
  const [mentions, tag] = useState<Record<string, string[]>>({})
  const [quotes, quote] = useState<Record<string, QuoteDraft | undefined>>({})
  const [pending, change] = useState<Record<string, Pending | undefined>>({})
  const reconcile = useCallback((id: string, messages: Message[]) => {
    change((current) => {
      const item = current[id]
      if (!item || !messages.some((m) => m.from === 'me' && m.operationId === item.operationId))
        return current
      return { ...current, [id]: undefined }
    })
  }, [])
  const clear = useCallback(() => {
    draft({})
    tag({})
    quote({})
    change({})
  }, [])
  return {
    clear,
    reconcile,
    forChat: (id: string) => ({
      draft: drafts[id] ?? '',
      mentions: mentions[id],
      quote: quotes[id],
      setQuote: (value?: QuoteDraft) => quote((items) => ({ ...items, [id]: value })),
      setDraft: (text: string, member?: string) => {
        draft((d) => ({ ...d, [id]: text }))
        tag((current) => {
          if (!member && !current[id]?.length) return current
          const next = new Set(current[id])
          if (member) next.add(member)
          return { ...current, [id]: [...next].filter((id) => containsMention(text, id)) }
        })
      },
      pending: pending[id],
      setPending: (item?: Pending, expected?: string) =>
        change((items) => {
          if (expected && items[id]?.operationId !== expected) return items
          return { ...items, [id]: item }
        }),
    }),
  }
}
