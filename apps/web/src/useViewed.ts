import { useEffect, useRef, useState, type RefObject } from 'react'
import { viewResultSchema, type Chat, type ChatCounts, type Page } from '@sift/shared'
import { linkRequest } from './linkRequest'

export function useViewed(
  log: RefObject<HTMLDivElement | null>,
  chat: Chat,
  page: Page | undefined,
  active: boolean,
  receipts: boolean,
  update?: (id: string, remaining: number, counts?: ChatCounts) => void,
) {
  const [warning, warn] = useState('')
  const attempted = useRef(new Set<string>())
  const lastRequest = useRef(0)
  const id = chat.id
  const fresh = page?.arrivals?.count ?? chat.newInSift
  useEffect(() => {
    const el = log.current
    if (!el || !active || !page || (!fresh && !receipts) || !update) return
    const messages = page.messages
    const newest = messages.at(-1)
    if (!newest) return
    let timer: number
    let stopped = false
    const check = () => {
      if (
        stopped ||
        document.hidden ||
        !document.hasFocus() ||
        !navigator.onLine ||
        document.querySelector('[role=dialog]')
      )
        return
      const bounds = el.getBoundingClientRect()
      const visible = (node: HTMLElement) => {
        const rect = node.getBoundingClientRect()
        return (
          rect.height > 0 &&
          rect.width > 0 &&
          rect.top >= Math.max(0, bounds.top) - 1 &&
          rect.bottom <= Math.min(window.innerHeight, bounds.bottom) + 1
        )
      }
      // Only mounted bubbles can be read. Their logical indexes survive windowing.
      const nodes = [...el.querySelectorAll<HTMLElement>('[data-bubble]')]
      const tail = nodes.at(-1)
      if (!tail || Number(tail.dataset.messageIndex) !== messages.length - 1) return
      const last = tail.getBoundingClientRect()
      const rowEnd = tail.closest('.photo-set')?.getBoundingClientRect().bottom ?? last.bottom
      // A long message can fill more than the entire viewport. Reaching its end
      // advances the local badge, but only fully visible bubbles qualify for receipts.
      if (
        last.width <= 0 ||
        last.height <= 0 ||
        last.bottom <= Math.max(0, bounds.top) ||
        rowEnd > Math.min(window.innerHeight, bounds.bottom) + 1
      )
        return
      const ids: string[] = []
      for (const node of nodes.slice(-30)) {
        const m = messages[Number(node.dataset.messageIndex)]
        if (!m) continue
        if (
          m.from !== 'them' ||
          !visible(node) ||
          (!m.newInSift && !(receipts && m.receiptEligible))
        )
          continue
        const key = String(receipts) + '/' + m.id
        if (attempted.current.has(key)) continue
        attempted.current.add(key)
        ids.push(m.id)
      }
      const through = page.arrivals?.through
      const badgeKey = 'badge/' + through + '/' + newest.id
      const clear = through && !attempted.current.has(badgeKey)
      if (!ids.length && !clear) return
      if (clear) attempted.current.add(badgeKey)
      const request = ++lastRequest.current
      void linkRequest('viewed', {
        chatId: id,
        latest: newest.id,
        ids,
        receipts: receipts && !!ids.length,
        through: clear ? through : undefined,
      })
        .then(async (res) => {
          const result = viewResultSchema.parse(await res.json())
          // A background history refresh may have already replaced this effect.
          if (request === lastRequest.current) update(id, result.remaining, result.counts)
        })
        .catch((error) => {
          if (clear) attempted.current.delete(badgeKey)
          if (error === 409) {
            // The server refused the stale snapshot before issuing a receipt.
            for (const messageId of ids)
              attempted.current.delete(String(receipts) + '/' + messageId)
          } else if (!stopped)
            warn(
              receipts
                ? 'Couldn’t confirm read receipts.'
                : 'Couldn’t update the new message count.',
            )
        })
    }
    const schedule = () => {
      clearTimeout(timer)
      timer = window.setTimeout(check, 600)
    }
    const cancel = () => clearTimeout(timer)
    window.addEventListener('focus', schedule)
    window.addEventListener('blur', cancel)
    document.addEventListener('visibilitychange', schedule)
    window.addEventListener('resize', schedule)
    el.addEventListener('scroll', schedule)
    schedule()
    return () => {
      stopped = true
      cancel()
      window.removeEventListener('focus', schedule)
      window.removeEventListener('blur', cancel)
      window.removeEventListener('resize', schedule)
      document.removeEventListener('visibilitychange', schedule)
      el.removeEventListener('scroll', schedule)
    }
  }, [active, receipts, chat.kind, id, log, page, fresh, update])
  return warning
}
