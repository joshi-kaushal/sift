import { useCallback, useState } from 'react'
import type { Pending } from './App'
import { messageSchema, type Message, type Send } from '@sift/shared'
import { linkRequest } from './linkRequest'
import { Rejected } from './api'

export async function sendReply(input: Send) {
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
  const [pending, change] = useState<Record<string, Pending | undefined>>({})
  const reconcile = useCallback((id: string, messages: Message[]) => {
    change((current) => {
      const item = current[id]
      if (
        !item ||
        !messages.some(
          (m) => m.type === 'text' && m.from === 'me' && m.operationId === item.operationId,
        )
      )
        return current
      return { ...current, [id]: undefined }
    })
  }, [])
  const clear = useCallback(() => {
    draft({})
    change({})
  }, [])
  return {
    clear,
    reconcile,
    forChat: (id: string) => ({
      draft: drafts[id] ?? '',
      setDraft: (text: string) => draft((d) => ({ ...d, [id]: text })),
      pending: pending[id],
      setPending: (item?: Pending, expected?: string) =>
        change((items) => {
          if (expected && items[id]?.operationId !== expected) return items
          return { ...items, [id]: item }
        }),
    }),
  }
}
