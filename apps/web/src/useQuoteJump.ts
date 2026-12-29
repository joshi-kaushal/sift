import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import type { Message } from '@sift/shared'

export function original(reply: Message, messages: Message[]) {
  const matches = messages.filter(
    (m) =>
      m.chatId === reply.chatId &&
      m.id !== reply.id &&
      (reply.quote?.id
        ? m.id === reply.quote.id
        : !!reply.replyKey && m.originKeys?.includes(reply.replyKey)),
  )
  if (!matches.length) return
  const [source] = matches
  if (matches.length !== 1 || source.deleted || (source.type === 'attachment' && source.viewOnce))
    return null
  return source.id
}

export function useQuoteJump(
  messages: Message[] | undefined,
  next: string | null | undefined,
  busy: boolean,
  blocked: boolean,
  older: () => Promise<void>,
  reveal: (id: string) => void,
) {
  const [request, seek] = useState<Message>()
  const [back, remember] = useState<string>()
  const [notice, report] = useState('')
  const [highlight, mark] = useState<{ id: string }>()
  const seen = useRef(new Set<string>())
  const load = useEffectEvent(older)
  const center = useEffectEvent(reveal)
  useEffect(() => {
    if (!request || busy || !messages) return
    const id = original(request, messages)
    if (id) {
      remember(request.id)
      mark({ id })
      seek(undefined)
    } else if (
      id === null ||
      blocked ||
      !next ||
      seen.current.has(next) ||
      seen.current.size >= 10
    ) {
      report(
        blocked ? 'Couldn’t load earlier messages.' : 'Original unavailable in synced history.',
      )
      seek(undefined)
    } else {
      seen.current.add(next)
      void load()
    }
  }, [request, busy, blocked, next, messages])
  useLayoutEffect(() => {
    if (!highlight) return
    center(highlight.id)
    const timer = window.setTimeout(() => mark(undefined), 1800)
    return () => clearTimeout(timer)
  }, [highlight])
  function clear() {
    seek(undefined)
    remember(undefined)
    report('')
    mark(undefined)
  }
  return {
    highlight: highlight?.id,
    back,
    notice,
    clear,
    loading: !!request,
    jump(message: Message) {
      clear()
      seen.current.clear()
      seek(message)
    },
    returnToReply() {
      if (back) mark({ id: back })
      remember(undefined)
    },
  }
}
