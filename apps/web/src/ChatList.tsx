import { memo } from 'react'
import { CheckCheck, Image, Mic, Pin, BellOff } from 'lucide-react'
import type { Chat, ChatCounts, QuoteDraft, Send } from '@sift/shared'
import { Avatar } from './Avatar'
import { DeliveryMark } from './DeliveryMark'
import { Formatted } from './Formatted'
import { dayLabel, time } from './format'

const filters = ['All', 'Personal', 'Groups'] as const
export type Filter = (typeof filters)[number]

export type Pending = Send & {
  mentions?: string[]
  state: 'sending' | 'unknown' | 'failed'
  quote?: QuoteDraft
  attachment?: boolean
  voice?: true
  progress?: number
}

export function ChatFilters({
  active,
  choose,
  chats,
  counts,
}: {
  active: Filter
  choose: (value: Filter) => void
  chats: Chat[]
  counts?: ChatCounts
}) {
  const total = (kind: Chat['kind']) =>
    counts?.[kind] ??
    chats.filter(
      (chat) =>
        chat.kind === kind &&
        !chat.preferences?.muted &&
        !chat.preferences?.archived &&
        (chat.unread || chat.newInSift),
    ).length
  return (
    <div className="filters" role="group" aria-label="Chat filters">
      {filters.map((value) => {
        const count = value === 'All' ? 0 : total(value === 'Personal' ? 'personal' : 'group')
        const description = count
          ? count + (count === 1 ? ' chat' : ' chats') + ' with new messages in Sift'
          : undefined
        return (
          <button
            key={value}
            aria-label={value}
            aria-description={description}
            title={description}
            aria-pressed={active === value}
            onClick={() => choose(value)}
          >
            {value}
            {count > 0 && (
              <span className="tab-count" aria-hidden="true">
                {count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export function filterChats(chats: Chat[], filter: Filter, query: string) {
  const term = query.trim().toLowerCase()
  return chats.filter(
    (c) =>
      (filter === 'All' || (filter === 'Personal' ? c.kind === 'personal' : c.kind === 'group')) &&
      c.name.toLowerCase().includes(term),
  )
}

export function ChatRow({
  chat,
  active,
  open,
  readOnly = false,
}: {
  chat: Chat
  active: boolean
  open: () => void
  readOnly?: boolean
}) {
  return (
    <button className="chat-row" aria-current={active ? 'true' : undefined} onClick={open}>
      <ChatPreview chat={chat} readOnly={readOnly} />
    </button>
  )
}

const ChatPreview = memo(function ChatPreview({
  chat,
  readOnly,
}: {
  chat: Chat
  readOnly: boolean
}) {
  const { last, unread } = chat
  return (
    <>
      <Avatar chat={chat} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <strong className="truncate">{chat.name}</strong>
          {chat.preferences?.pinned && <Pin size={14} className="chat-flag" aria-label="Pinned" />}
          {chat.preferences?.muted && (
            <BellOff size={14} className="chat-flag" aria-label="Muted" />
          )}
          {last && (
            <time className={unread ? 'unread' : ''}>
              {dayLabel(last.at) === 'Today' ? time(last.at) : dayLabel(last.at)}
            </time>
          )}
        </span>
        <span className="preview">
          {last?.from === 'me' &&
            (readOnly ? (
              last.delivery ? (
                <DeliveryMark value={last.delivery} />
              ) : (
                'You · '
              )
            ) : (
              <CheckCheck size={16} />
            ))}
          {last?.type === 'attachment' &&
            !last.viewOnce &&
            (last.voice ? <Mic size={15} /> : <Image size={15} />)}
          <span className="truncate">
            {last?.sender && last.sender + ': '}
            {last?.quote?.kind && last.quote.text + ' · '}
            {last?.type === 'text' ? (
              <Formatted text={last.text} />
            ) : (
              (last?.text ?? (readOnly ? 'Preview unavailable' : 'No messages yet'))
            )}
          </span>
          {readOnly && !!chat.newInSift && (
            <span
              className={
                'count sift-count' +
                (chat.preferences?.muted || chat.preferences?.archived ? ' quiet-count' : '')
              }
              title="New messages observed in Sift"
              aria-label={chat.newInSift + ' new in Sift'}
            >
              {chat.newInSift} new
            </span>
          )}
          {!!unread && (
            <span className="count" aria-label={unread + ' unread'}>
              {unread}
            </span>
          )}
        </span>
      </span>
    </>
  )
})
