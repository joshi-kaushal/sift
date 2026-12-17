import { useEffect, useState, useCallback } from 'react'
import {
  Search,
  CheckCheck,
  X,
  Image,
  FlaskConical,
  Settings,
  Sun,
  Moon,
  Monitor,
  Pin,
  BellOff,
} from 'lucide-react'
import type { Chat, ChatCounts, Message, Send, QuoteDraft } from '@sift/shared'
import { Button, Modal } from './ui'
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
  return chats.filter(
    (c) =>
      (filter === 'All' || (filter === 'Personal' ? c.kind === 'personal' : c.kind === 'group')) &&
      c.name.toLowerCase().includes(query.trim().toLowerCase()),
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
  const { last, unread } = chat
  return (
    <button className="chat-row" aria-current={active ? 'true' : undefined} onClick={open}>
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
          {last?.type === 'attachment' && <Image size={15} />}
          <span className="truncate">
            {last?.sender && last.sender + ': '}
            {last?.text ?? (readOnly ? 'Preview unavailable' : 'No messages yet')}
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
    </button>
  )
}
export function App() {
  const [chats, setChats] = useState<Chat[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [filter, setFilter] = useState<Filter>('Personal')
  const [query, setQuery] = useState('')
  const [id, select] = useState<string>()
  const [settings, setSettings] = useState(false)
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') ?? 'System')
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [pending, setPending] = useState<Record<string, Pending | undefined>>({})
  const [online, setOnline] = useState(navigator.onLine)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('theme', theme)
  }, [theme])
  useEffect(() => {
    function connect() {
      setOnline(navigator.onLine)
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
  }, [])
  useEffect(() => {
    let stale = false
    setStatus('loading')
    api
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
  }, [attempt])
  const onRead = useCallback(
    (updated: Chat) =>
      setChats((items) =>
        items.map((c) => (c.id === updated.id ? { ...c, unread: updated.unread } : c)),
      ),
    [],
  )
  const active = chats.find((c) => c.id === id)
  const shown = filterChats(chats, filter, query)
  function openChat(chatId: string) {
    if (matchMedia('(max-width: 760px)').matches && !history.state?.thread)
      history.pushState({ thread: true }, '')
    select(chatId)
  }
  function updateFilter(value: Filter) {
    setFilter(value)
    if (active && !filterChats([active], value, '').length)
      select(filterChats(chats, value, query)[0]?.id)
  }
  function back() {
    if (history.state?.thread) history.back()
    else select(undefined)
  }
  const sent = useCallback((message: Message) => {
    setChats((items) =>
      items
        .map((c) => (c.id === message.chatId ? { ...c, last: message } : c))
        .sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0)),
    )
  }, [])
  useEffect(() => {
    if (!online) return
    let stale = false
    for (const item of Object.values(pending)) {
      if (item?.state !== 'unknown') continue
      api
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
  }, [online, pending, sent])
  return (
    <main className={'shell ' + (active ? 'selected' : '')}>
      <aside className="sidebar" aria-label="Chats">
        <div className="brand">
          <img src="/sift.svg" alt="" width="32" height="32" />
          Sift
          <Button
            className="ml-auto"
            aria-label="Settings"
            title="Settings"
            onClick={() => setSettings(true)}
          >
            <Settings size={21} />
          </Button>
        </div>
        <div className="tools">
          <label className="search">
            <Search size={18} />
            <input
              placeholder="Search chats"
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
          <ChatFilters active={filter} choose={updateFilter} chats={chats} />
        </div>
        <div className="list">
          {status === 'loading' ? (
            <p className="notice">Loading chats…</p>
          ) : status === 'error' ? (
            <p role="alert" className="notice">
              Couldn’t load chats. <button onClick={() => retry((n) => n + 1)}>Retry</button>
            </p>
          ) : shown.length ? (
            shown.map((c) => (
              <ChatRow key={c.id} chat={c} active={c.id === id} open={() => openChat(c.id)} />
            ))
          ) : (
            <p className="notice">No matching chats</p>
          )}
        </div>
        <div className="foot">
          <FlaskConical size={15} /> Mock mode{' '}
          <span className="ml-auto">{online ? 'Fictional chats' : 'Offline'}</span>
        </div>
      </aside>
      {active ? (
        <Thread
          key={active.id}
          chat={active}
          back={back}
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
          <img width="44" src="/sift.svg" alt="" />
          Select a chat to get started
        </section>
      )}
      {settings && (
        <Modal title="Settings" onClose={() => setSettings(false)}>
          <h3>Appearance</h3>
          <div className="filters my-3">
            {(['Light', 'Dark', 'System'] as const).map((name, i) => {
              const Icon = [Sun, Moon, Monitor][i]
              return (
                <button key={name} aria-pressed={name === theme} onClick={() => setTheme(name)}>
                  <Icon size={16} />
                  {name}
                </button>
              )
            })}
          </div>
          <h3 className="mt-6">Mock mode</h3>
          <p>
            These conversations are fictional. Messages stay in memory on this server until it
            restarts. Reloading clears drafts. WhatsApp is disconnected.
          </p>
        </Modal>
      )}
    </main>
  )
}
