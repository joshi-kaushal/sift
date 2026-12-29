import { Fragment, type ReactNode } from 'react'
import type { Message } from '@sift/shared'
import { dayLabel } from './api'

type Divider = { id: string; count: number; partial: boolean }
function isPhoto(m: Message) {
  return (
    m.type === 'attachment' &&
    !m.deleted &&
    !m.viewOnce &&
    !m.sticker &&
    !m.voice &&
    !m.quote &&
    !!(m.art || m.canViewPhoto || m.file?.mime.startsWith('image/'))
  )
}

// Visual grouping only. Never infer a shared sender from a group display name.
export function conversationRows(items: Message[], group: boolean, divider?: string) {
  const rows: { start: number; end: number }[] = []
  for (let i = 0; i < items.length;) {
    const first = items[i]
    const start = i++
    if (isPhoto(first) && (!group || first.from === 'me' || first.memberId)) {
      while (i < items.length && i - start < 4) {
        const m = items[i]
        if (
          m.id === divider ||
          !isPhoto(m) ||
          first.chatId !== m.chatId ||
          first.from !== m.from ||
          first.memberId !== m.memberId ||
          m.at - first.at > 60_000 ||
          m.at < first.at ||
          new Date(first.at).toDateString() !== new Date(m.at).toDateString()
        )
          break
        i++
      }
    }
    rows.push({ start, end: i })
  }
  return rows
}
export function ConversationRows({
  items,
  group,
  divider,
  children,
}: {
  items: Message[]
  group: boolean
  divider?: Divider
  children: (message: Message, index: number) => ReactNode
}) {
  const rows = conversationRows(items, group, divider?.id)
  return rows.map(({ start, end }) => {
    const first = items[start]
    const date = dayLabel(first.at)
    const separate = !start || dayLabel(items[start - 1].at) !== date
    const count = end - start
    return (
      <Fragment key={first.id}>
        {separate && <div className="day">{date}</div>}
        {divider?.id === first.id && (
          <div className="new-divider" role="separator">
            {divider.count} new {divider.count === 1 ? 'message' : 'messages'}
            {divider.partial && ' loaded'}
          </div>
        )}
        {count === 1 ? (
          children(first, start)
        ) : (
          <div
            className={'photo-set ' + first.from}
            role="group"
            aria-label={count + ' photos'}
            data-count={count}
          >
            {items.slice(start, end).map((item, i) => children(item, start + i))}
          </div>
        )}
      </Fragment>
    )
  })
}
