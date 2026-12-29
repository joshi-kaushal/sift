import { Organize, OrganizedRow } from './Organize'
import { Archive, ArrowLeft, Search, SquarePen, X } from 'lucide-react'
import { Demo } from './demo'
import { useContext, useEffect, useState, useCallback } from 'react'
import type { Chat, QuoteDraft } from '@sift/shared'
import { Button } from './ui'
import { SettingsButton } from './Settings'
import { MessageSearch, type SearchTarget } from './MessageSearch'
import { NewChat } from './NewChat'
import { useChatNavigation } from './shortcuts'
import { ChatFilters, filterChats, type Filter, type Pending } from './ChatList'
import { Thread } from './Thread'

// Browser-only demo inbox; requires Demo.Provider from site/demo.
export function App() {
  const demo = useContext(Demo)
  if (!demo) throw Error('Demo inbox requires Demo.Provider')
  const [quotes, setQuotes] = useState<Record<string, QuoteDraft | undefined>>({})
  const [chats, setChats] = useState<Chat[]>([])
  useEffect(() => demo.subscribe(setChats), [demo])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [filter, setFilter] = useState<Filter>('Personal')
  const [query, setQuery] = useState('')
  const [id, select] = useState<string>()
  const [target, jump] = useState<SearchTarget>()
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [pending, setPending] = useState<Record<string, Pending | undefined>>({})
  const [attempt, retry] = useState(0)
  useEffect(() => {
    function back() {
      select(undefined)
    }
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  useEffect(() => {
    let stale = false
    setStatus('loading')
    demo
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
  }, [attempt, demo])
  const onRead = useCallback(
    (updated: Chat) =>
      setChats((items) =>
        items.map((c) => (c.id === updated.id ? { ...c, unread: updated.unread } : c)),
      ),
    [],
  )
  const active = chats.find((c) => c.id === id)
  const [organizing, organize] = useState<{ chat: Chat; anchor: HTMLElement }>()
  const [picking, pick] = useState(false)
  const [archived, viewArchive] = useState(false)
  const visible = chats.filter((c) => !!c.preferences?.archived === archived)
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
  const sent = useCallback(() => {
    // Demo inbox updates its chat list through subscribe().
  }, [])
  return (
    <main className={'shell ' + (active ? 'selected' : '')}>
      <aside className="sidebar" aria-label="Chats" onKeyDown={navigation.navigate}>
        <div className="brand">
          <img src={demo.logo} alt="" width="32" height="32" />
          {archived ? 'Archived' : 'Sift'}
          <SettingsButton />
          {demo.contacts && (
            <Button aria-label="New chat" title="New chat" onClick={() => pick(true)}>
              <SquarePen size={19} />
            </Button>
          )}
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
            local={visible}
            open={(chat, hit) => openChat(chat.id, hit)}
          />
          {status === 'loading' ? (
            <p className="notice">Loading chats…</p>
          ) : status === 'error' ? (
            <p role="alert" className="notice">
              Couldn’t load chats. <button onClick={() => retry((n) => n + 1)}>Retry</button>
            </p>
          ) : shown.length ? (
            shown.map((c) => (
              <OrganizedRow
                key={c.id}
                chat={c}
                active={c.id === id}
                open={() => openChat(c.id)}
                organize={(anchor) => organize({ anchor, chat: c })}
              />
            ))
          ) : (
            <p className="notice no-chat-results">No matching chats</p>
          )}
        </div>
      </aside>
      {picking && (
        <NewChat
          online
          close={() => pick(false)}
          open={(chat) => {
            pick(false)
            viewArchive(!!chat.preferences?.archived)
            setFilter('Personal')
            setQuery('')
            openChat(chat.id)
          }}
        />
      )}
      {organizing && (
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
          setQuote={(quote) => setQuotes((q) => ({ ...q, [active.id]: quote }))}
          chat={active}
          back={navigation.leaveChat}
          online
          draft={drafts[active.id] ?? ''}
          setDraft={(text) => setDrafts((d) => ({ ...d, [active.id]: text }))}
          pending={pending[active.id]}
          setPending={(item) => setPending((p) => ({ ...p, [active.id]: item }))}
          sent={sent}
          onRead={onRead}
        />
      ) : (
        <section className="welcome">
          <img width="44" src={demo.logo} alt="" />
          Select a chat
        </section>
      )}
    </main>
  )
}
