import { HistoryBlock } from './HistoryBlock'
import { Fragment, useMemo, useState, type RefObject, type ReactNode } from 'react'
import type { Message } from '@sift/shared'
import { dayLabel } from './format'

type Divider = { id: string; count: number; partial: boolean }
function isPhoto(m: Message) {
  return (
    m.type === 'attachment' &&
    !m.deleted &&
    !m.viewOnce &&
    !m.sticker &&
    !m.voice &&
    !m.quote &&
    !!(m.canViewPhoto || m.file?.mime.startsWith('image/'))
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
function isViewablePhoto(m: Message, includeFiles: boolean) {
  return (
    m.type === 'attachment' &&
    !m.deleted &&
    !m.viewOnce &&
    !m.sticker &&
    !m.voice &&
    (includeFiles
      ? !!(m.file?.mime.startsWith('image/') || m.canViewPhoto)
      : !m.file && !!m.canViewPhoto)
  )
}

export function photoGroup(
  items: Message[],
  group: boolean,
  divider: string | undefined,
  targetId: string,
  includeFiles = false,
) {
  const row = conversationRows(items, group, divider).find(({ start, end }) =>
    items.slice(start, end).some((item) => item.id === targetId),
  )
  if (!row) return []
  return items.slice(row.start, row.end).filter((item) => isViewablePhoto(item, includeFiles))
}

export function ConversationRows({
  root,
  pinned,
  items,
  group,
  divider,
  children,
}: {
  root: RefObject<HTMLDivElement | null>
  pinned: (string | undefined)[]
  items: Message[]
  group: boolean
  divider?: Divider
  children: (message: Message, index: number) => ReactNode
}) {
  const rows = useMemo(
    () => conversationRows(items, group, divider?.id),
    [items, group, divider?.id],
  )
  // Align blocks to an existing row so prepending history preserves measured blocks.
  const [origin] = useState(items[0]?.id)
  const blockSize = 15
  const offset =
    Math.max(
      0,
      rows.findIndex((row) => items[row.start].id === origin),
    ) % blockSize
  function renderRow({ start, end }: { start: number; end: number }) {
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
  }
  const blocks = []
  for (let i = 0; i < rows.length;) {
    const end = Math.min(rows.length, i === 0 && offset ? offset : i + blockSize)
    const chunk = rows.slice(i, end)
    const low = chunk[0].start,
      high = chunk[chunk.length - 1].end
    const keep =
      rows.length <= 60 ||
      // Measure a full 30-message prepend before Thread restores the visible anchor.
      i < 30 ||
      end === rows.length ||
      items.slice(low, high).some((item) => item.id === divider?.id || pinned.includes(item.id))
    blocks.push(
      <HistoryBlock
        key={items[low].id}
        root={root}
        pinned={keep}
        estimate={chunk.length * 76}
        render={() => chunk.map(renderRow)}
      />,
    )
    i = end
  }
  return blocks
}
