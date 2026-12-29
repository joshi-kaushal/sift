import { Formatted } from './Formatted'
import { Organize, OrganizedRow } from './Organize'
import { Archive, ArrowLeft } from 'lucide-react'
import { Demo } from './demo'
import { memo, useContext, useEffect, useState, useCallback } from 'react'
import { Search, CheckCheck, X, Image, Mic, FlaskConical, Pin, BellOff } from 'lucide-react'
import type { Chat, ChatCounts, Message, Send, QuoteDraft } from '@sift/shared'
import { Button } from './ui'
import { SettingsButton } from './Settings'
import { MessageSearch, type SearchTarget } from './MessageSearch'
import { useChatNavigation } from './shortcuts'
import { api, dayLabel, time } from './api'
import { Avatar } from './Avatar'
import { Thread } from './Thread'
import { DeliveryMark } from './DeliveryMark'

const filters = ['All', 'Personal', 'Groups'] as const
type Filter = (typeof filters)[number]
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
export type Pending = Send & {
  mentions?: string[]
  state: 'sending' | 'unknown' | 'failed'
  quote?: QuoteDraft
  attachment?: boolean
  voice?: true
  progress?: number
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
export function App() {
  const demo = useContext(Demo)
  const inbox = demo ?? api
  const [quotes, setQuotes] = useState<Record<string, QuoteDraft | undefined>>({})
  const [chats, setChats] = useState<Chat[]>([])
  useEffect(() => demo?.subscribe(setChats), [demo])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [filter, setFilter] = useState<Filter>('Personal')
  const [query, setQuery] = useState('')
  const [id, select] = useState<string>()
  const [target, jump] = useState<SearchTarget>()
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [pending, setPending] = useState<Record<string, Pending | undefined>>({})
  const [online, setOnline] = useState(!!demo || navigator.onLine)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    function connect() {
      setOnline(!!demo || navigator.onLine)
    }
    function back() {
      select(undefined)
    }
    window.addEventListener('online', connect)
    window.addEventListener('offline', connect)
    window.addEventListener('popstate', back)
    return () => {
      window.removeEventListener('online', connect)
      window.removeEventListener('offline', connect)
      window.removeEventListener('popstate', back)
    }
  }, [demo])
  useEffect(() => {
    let stale = false
    setStatus('loading')
    inbox
      .chats()
      .then((items) => {
        if (stale) return
        setChats(items)
        setStatus('ready')
        if (matchMedia('(min-width: 761px)').matches)
          select(items.find((c) => c.kind === 'personal')?.id)
      })
      .catch(() => {
        if (!stale) setStatus('error')
      })
    return () => {
      stale = true
    }
  }, [attempt, inbox])
  const onRead = useCallback(
    (updated: Chat) =>
      setChats((items) =>
        items.map((c) => (c.id === updated.id ? { ...c, unread: updated.unread } : c)),
      ),
    [],
  )
  const active = chats.find((c) => c.id === id)
  const [organizing, organize] = useState<{ chat: Chat; anchor: HTMLElement }>()
  const [archived, viewArchive] = useState(false)
  const visible = demo ? chats.filter((c) => !!c.preferences?.archived === archived) : chats
  const shown = filterChats(visible, filter, query)
  function openChat(chatId: string, match?: SearchTarget) {
    jump(match)
    if (matchMedia('(max-width: 760px)').matches && !history.state?.thread)
      history.pushState({ thread: true }, '')
    select(chatId)
  }
  function updateFilter(value: Filter) {
    jump(undefined)
    setFilter(value)
    if (active && !filterChats([active], value, '').length)
      select(filterChats(visible, value, query)[0]?.id)
  }
  function back() {
    if (history.state?.thread) history.back()
    else select(undefined)
  }
  const navigation = useChatNavigation(!!active, back, () => setQuery(''))
  const sent = useCallback(
    (message: Message) => {
      if (demo) return
      setChats((items) =>
        items
          .map((c) => (c.id === message.chatId ? { ...c, last: message } : c))
          .sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0)),
      )
    },
    [demo],
  )
  useEffect(() => {
    if (!online) return
    let stale = false
    for (const item of Object.values(pending)) {
      if (item?.state !== 'unknown') continue
      inbox
        .history(item.chatId)
        .then(({ messages }) => {
          const match = messages.find(
            (m) => m.type === 'text' && m.operationId === item.operationId,
          )
          if (!stale && match) {
            sent(match)
            setPending((p) => ({ ...p, [item.chatId]: undefined }))
          }
        })
        .catch(() => {
          /* The outcome is still unknown. Never repeat the POST. */
        })
    }
    return () => {
      stale = true
    }
  }, [online, pending, sent, inbox])
  return (
    <main className={'shell ' + (active ? 'selected' : '')}>
      <aside className="sidebar" aria-label="Chats" onKeyDown={navigation.navigate}>
        <div className="brand">
          <img src={demo?.logo ?? '/sift.svg'} alt="" width="32" height="32" />
          {archived ? 'Archived' : 'Sift'}
          <SettingsButton mock />
          {demo && (
            <Button
              aria-label={archived ? 'Back to inbox' : 'Archived chats'}
              title={archived ? 'Back to inbox' : 'Archived chats'}
              onClick={() => {
                viewArchive(!archived)
                select(undefined)
                setFilter(archived ? 'Personal' : 'All')
                setQuery('')
              }}
            >
              {archived ? <ArrowLeft size={19} /> : <Archive size={19} />}
            </Button>
          )}
        </div>
        <div className="tools">
          <label className="search">
            <Search size={18} />
            <input
              placeholder="Search chats"
              ref={navigation.search}
              aria-keyshortcuts="Control+k Meta+k"
              type="text"
              aria-label="Search chats"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <Button aria-label="Clear search" onClick={() => setQuery('')}>
                <X size={16} />
              </Button>
            )}
          </label>
          <ChatFilters active={filter} choose={updateFilter} chats={visible} />
        </div>
        <div className="list">
          <MessageSearch
            key={query.trim()}
            term={query.trim()}
            mock={visible}
            open={(chat, hit) => openChat(chat.id, hit)}
          />
          {status === 'loading' ? (
            <p className="notice">Loading chats…</p>
          ) : status === 'error' ? (
            <p role="alert" className="notice">
              Couldn’t load chats. <button onClick={() => retry((n) => n + 1)}>Retry</button>
            </p>
          ) : shown.length ? (
            shown.map((c) =>
              demo ? (
                <OrganizedRow
                  key={c.id}
                  chat={c}
                  active={c.id === id}
                  open={() => openChat(c.id)}
                  organize={(anchor) => organize({ anchor, chat: c })}
                />
              ) : (
                <ChatRow key={c.id} chat={c} active={c.id === id} open={() => openChat(c.id)} />
              ),
            )
          ) : (
            <p className="notice no-chat-results">No matching chats</p>
          )}
        </div>
        {!demo && (
          <div className="foot">
            <FlaskConical size={15} /> Mock mode{' '}
            <span className="ml-auto">{online ? 'Fictional chats' : 'Offline'}</span>
          </div>
        )}
      </aside>
      {demo && organizing && (
        <Organize
          anchor={organizing.anchor}
          chat={organizing.chat}
          online
          close={() => organize(undefined)}
          saved={(p) => {
            if (p.archived !== archived && organizing.chat.id === id) select(undefined)
            organize(undefined)
          }}
        />
      )}
      {active ? (
        <Thread
          key={active.id}
          forwarded={(chat) => {
            viewArchive(false)
            setFilter(chat.kind === 'group' ? 'Groups' : 'Personal')
            setQuery('')
            openChat(chat.id)
          }}
          initialSearch={target}
          quote={quotes[active.id]}
          setQuote={demo ? (quote) => setQuotes((q) => ({ ...q, [active.id]: quote })) : undefined}
          chat={active}
          back={navigation.leaveChat}
          online={online}
          draft={drafts[active.id] ?? ''}
          setDraft={(text) => setDrafts((d) => ({ ...d, [active.id]: text }))}
          pending={pending[active.id]}
          setPending={(item) => setPending((p) => ({ ...p, [active.id]: item }))}
          sent={sent}
          onRead={onRead}
        />
      ) : (
        <section className="welcome">
          <img width="44" src={demo?.logo ?? '/sift.svg'} alt="" />
          Select a chat
        </section>
      )}
    </main>
  )
}
