import { MoreResults } from './MoreResults'
import { useEffect, useState, useCallback, useRef } from 'react'
import { Archive, ArrowLeft, RefreshCw, Search, X, SquarePen } from 'lucide-react'
import { Organize, OrganizedRow } from './Organize'
import {
  overviewSchema,
  pageSchema,
  type Chat,
  type ChatCounts,
  type InboxScope,
} from '@sift/shared'
import { Button } from './ui'
import { SettingsButton } from './Settings'
import { useChatNavigation } from './shortcuts'
import { ChatFilters, filterChats } from './ChatList'
import { Thread } from './Thread'
import { NewChat } from './NewChat'
import { MessageSearch, type SearchTarget } from './MessageSearch'
import { linkRequest } from './linkRequest'
import { useChanges } from './useChanges'
import type { useReplies } from './useReplies'

async function loadHistory(chatId: string, before?: string) {
  return pageSchema.parse(await (await linkRequest('history', { chatId, before })).json())
}

export function Personal({
  close,
  replies,
  connected,
}: {
  close: () => void
  replies: ReturnType<typeof useReplies>
  connected: boolean
}) {
  const [scope, switchScope] = useState<InboxScope>('Personal')
  const [archived, showArchive] = useState(false)
  const [organizing, organize] = useState<{ chat: Chat; anchor: HTMLElement }>()
  const view = '&scope=' + scope + (archived ? '&archived=true' : '')
  const organizationRevision = useRef<number | undefined>(undefined)
  const updates = useChanges(true)
  const online = connected && updates.online
  const [chats, list] = useState<Chat[]>([])
  const [counts, setCounts] = useState<ChatCounts>()
  const viewRevision = useRef(0)
  const viewed = useCallback((id: string, remaining: number, totals?: ChatCounts) => {
    viewRevision.current++
    setCounts(totals)
    list((current) =>
      current.map((chat) =>
        chat.id === id ? { ...chat, newInSift: remaining || undefined } : chat,
      ),
    )
  }, [])
  const [offset, more] = useState(0)
  const [next, cursor] = useState<number | null>(null)
  const [attempt, retry] = useState(0)
  const [status, setStatus] = useState<'busy' | 'ready' | 'failed'>('busy')
  const [query, search] = useState('')
  const [picking, pick] = useState(false)
  const [selected, select] = useState<Chat>()
  const [target, jump] = useState<SearchTarget>()
  const [refreshCount, refresh] = useState(0)
  const revision = updates.revision + refreshCount
  const [delayed, delay] = useState(false)
  const [missingSaved, setMissingSaved] = useState(false)
  const loadOverview = useCallback(async (path: string) => {
    const before = viewRevision.current
    const read = async () => overviewSchema.parse(await (await linkRequest(path)).json())
    const data = await read()
    // A delayed list response can otherwise restore a badge we just cleared.
    return before === viewRevision.current ? data : read()
  }, [])
  useEffect(() => {
    if (!revision || !online || status === 'busy') return
    let stale = false
    loadOverview('personal?offset=0' + view)
      .then((data) => {
        if (stale) return
        setCounts(data.counts)
        delay(false)
        setMissingSaved(!!data.missingSavedChats)
        const changed = organizationRevision.current !== data.organizationRevision
        organizationRevision.current = data.organizationRevision
        if (changed) {
          cursor(data.next)
          more(0)
        }
        list((existing) => {
          const rows = new Map((changed ? [] : existing).map((chat) => [chat.id, chat]))
          for (const chat of data.chats) rows.set(chat.id, chat)
          return [...rows.values()].sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0))
        })
      })
      .catch(() => {
        if (!stale) delay(true)
      })
    return () => {
      stale = true
    }
  }, [revision, online, status, view, loadOverview])
  useEffect(() => {
    let stale = false
    setStatus('busy')
    loadOverview('personal?offset=' + offset + view)
      .then((data) => {
        if (stale) return
        if (data.next !== null && data.next <= offset) throw Error()
        if (offset && organizationRevision.current !== data.organizationRevision) {
          more(0)
          return
        }
        organizationRevision.current = data.organizationRevision
        setCounts(data.counts)
        setMissingSaved(!!data.missingSavedChats)
        list((existing) => {
          const rows = new Map((offset ? existing : []).map((chat) => [chat.id, chat]))
          for (const chat of data.chats) rows.set(chat.id, chat)
          return [...rows.values()].sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0))
        })
        cursor(data.next)
        delay(false)
        setStatus('ready')
      })
      .catch(() => {
        if (!stale) setStatus('failed')
      })
    return () => {
      stale = true
    }
  }, [offset, attempt, view, loadOverview])
  useEffect(() => {
    const back = () => select(undefined)
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  function open(chat: Chat, match?: SearchTarget) {
    jump(match)
    if (matchMedia('(max-width: 760px)').matches && !history.state?.thread)
      history.pushState({ thread: true }, '')
    select(chat)
  }
  function back() {
    if (history.state?.thread) history.back()
    else select(undefined)
  }
  const navigation = useChatNavigation(
    !!selected,
    back,
    () => search(''),
    online ? () => pick(true) : undefined,
  )
  function reload() {
    more(0)
    retry((n) => n + 1)
    refresh((n) => n + 1)
  }
  const shown = filterChats(chats, scope, query)
    .filter((chat) => !!chat.preferences?.archived === archived)
    .sort((a, b) => Number(!!b.preferences?.pinned) - Number(!!a.preferences?.pinned))
  function toggleArchive() {
    showArchive(!archived)
    list([])
    search('')
    more(0)
    cursor(null)
    select(undefined)
    delay(false)
    setStatus('busy')
  }
  function choose(value: InboxScope) {
    if (value === scope) return
    switchScope(value)
    list([])
    more(0)
    cursor(null)
    delay(false)
    setStatus('busy')
    if (selected && !filterChats([selected], value, '').length) select(undefined)
  }
  return (
    <main className={'shell ' + (selected ? 'selected' : '')}>
      <aside className="sidebar" aria-label={scope + ' chats'} onKeyDown={navigation.navigate}>
        <div className="brand linked-brand">
          <Button title="Manage device" aria-label="Manage device" onClick={close}>
            <ArrowLeft size={21} />
          </Button>
          <img src="/sift.svg" height="28" width="28" alt="" />
          Sift
          <Button
            className="ml-auto"
            title="New chat"
            aria-label="New chat"
            aria-keyshortcuts="Control+Shift+k Meta+Shift+k"
            disabled={!online}
            onClick={() => pick(true)}
          >
            <SquarePen size={20} />
          </Button>
          <Button
            title="Refresh chats"
            aria-label="Refresh chats"
            disabled={status === 'busy'}
            onClick={reload}
          >
            <RefreshCw size={19} />
          </Button>
          <SettingsButton />
        </div>
        <div className="tools">
          <div className="flex items-center gap-2">
            {archived && (
              <Button aria-label="Back to inbox" title="Back to inbox" onClick={toggleArchive}>
                <ArrowLeft size={20} />
              </Button>
            )}
            <label className="search min-w-0 flex-1">
              <Search size={18} />
              <input
                type="text"
                placeholder={archived ? 'Search archived chats' : 'Search loaded chats'}
                ref={navigation.search}
                aria-keyshortcuts="Control+k Meta+k"
                aria-label={archived ? 'Search archived chats' : 'Search loaded chats'}
                autoComplete="off"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              {query && (
                <Button aria-label="Clear search" onClick={() => search('')}>
                  <X size={16} />
                </Button>
              )}
            </label>
            {!archived && (
              <Button aria-label="Archived chats" title="Archived chats" onClick={toggleArchive}>
                <Archive size={20} />
              </Button>
            )}
          </div>
          <ChatFilters active={scope} choose={choose} chats={chats} counts={counts} />
        </div>
        <div className="list">
          <MessageSearch
            key={JSON.stringify([query.trim(), archived])}
            term={query.trim()}
            archived={archived}
            open={open}
          />
          {(!online || delayed) && (
            <p className="notice" role="status">
              {online ? 'Updates delayed' : 'Offline'}
            </p>
          )}
          {archived && (
            <h2 className="archive-heading">
              <Archive size={16} />
              Archived in Sift
            </h2>
          )}
          {missingSaved && status === 'ready' && (
            <p className="notice" role="status">
              {archived ? 'Some archived chats are unavailable.' : 'Some pins are unavailable.'}{' '}
              <button className="underline" onClick={reload}>
                Refresh
              </button>
            </p>
          )}
          {shown.map((chat) => (
            <OrganizedRow
              key={chat.id}
              chat={chat}
              active={selected?.id === chat.id}
              open={() => open(chat)}
              organize={(anchor) => organize({ chat, anchor })}
            />
          ))}
          {status === 'busy' ? (
            <p className="notice" role="status">
              Loading chats…
            </p>
          ) : status === 'failed' ? (
            <p className="notice" role="alert">
              Couldn’t load chats. <button onClick={() => retry((n) => n + 1)}>Retry</button>
            </p>
          ) : (
            <>
              {!shown.length && !missingSaved && next === null && (
                <p className="notice no-chat-results">
                  {query
                    ? 'No matching chats'
                    : archived
                      ? 'No archived chats in this view'
                      : scope === 'Groups'
                        ? 'No groups in the loaded history'
                        : scope === 'All'
                          ? 'No chats in the loaded history'
                          : 'No personal chats in the loaded history'}
                </p>
              )}
              {next !== null && (
                <div className="notice">
                  <MoreResults
                    key={next}
                    count={shown.length}
                    query={query}
                    online={online}
                    load={() => more(next)}
                  />
                </div>
              )}
            </>
          )}
        </div>
      </aside>
      {organizing && (
        <Organize
          {...organizing}
          online={online}
          close={() => organize(undefined)}
          saved={(preferences, totals) => {
            setCounts(totals)
            const id = organizing.chat.id
            list((current) =>
              current.map((chat) => (chat.id === id ? { ...chat, preferences } : chat)),
            )
            if (preferences.archived !== archived && selected?.id === id) select(undefined)
            organize(undefined)
            more(0)
            retry((n) => n + 1)
          }}
        />
      )}
      {picking && (
        <NewChat
          online={online}
          close={() => pick(false)}
          open={(person) => {
            pick(false)
            search('')
            if (archived !== !!person.preferences?.archived) toggleArchive()
            if (scope === 'Groups') choose('Personal')
            open(chats.find((chat) => chat.id === person.id) ?? person)
          }}
        />
      )}
      {selected ? (
        <Thread
          key={selected.id}
          forwarded={(chat) => {
            if (archived) toggleArchive()
            search('')
            if (scope !== 'All') choose(chat.kind === 'group' ? 'Groups' : 'Personal')
            open(chat)
          }}
          initialSearch={target}
          chat={chats.find((chat) => chat.id === selected.id) ?? selected}
          history={loadHistory}
          viewed={viewed}
          revision={revision}
          groupRevision={updates.groupRevision + refreshCount}
          {...replies.forChat(selected.id)}
          reconcile={replies.reconcile}
          changed={(message) =>
            list((current) =>
              current.map((chat) =>
                chat.id === message.chatId && chat.last?.id === message.id
                  ? { ...chat, last: message }
                  : chat,
              ),
            )
          }
          sent={(message) => {
            list((existing) => {
              const rows = new Map(existing.map((chat) => [chat.id, chat]))
              const chat = rows.get(message.chatId) ?? selected
              rows.set(message.chatId, { ...chat, last: message })
              return [...rows.values()].sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0))
            })
            refresh((n) => n + 1)
          }}
          online={online}
          back={navigation.leaveChat}
        />
      ) : (
        <section className="welcome">
          <img src="/sift.svg" width="44" alt="" />
          Select a chat
        </section>
      )}
    </main>
  )
}
