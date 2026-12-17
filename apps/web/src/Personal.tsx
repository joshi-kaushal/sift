import { useEffect, useState, useCallback } from 'react'
import { ArrowLeft, RefreshCw, Search, X, LockKeyhole, SquarePen } from 'lucide-react'
import {
  overviewSchema,
  pageSchema,
  type Chat,
  type ChatCounts,
  type InboxScope,
} from '@sift/shared'
import { Button } from './ui'
import { ChatFilters, ChatRow, filterChats } from './App'
import { Thread } from './Thread'
import { NewChat } from './NewChat'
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
  const updates = useChanges(true)
  const online = connected && updates.online
  const [chats, list] = useState<Chat[]>([])
  const [counts, setCounts] = useState<ChatCounts>()
  const viewed = useCallback((id: string, remaining: number, totals?: ChatCounts) => {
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
  const [refreshCount, refresh] = useState(0)
  const revision = updates.revision + refreshCount
  const [delayed, delay] = useState(false)
  useEffect(() => {
    if (!revision || !online || status === 'busy') return
    let stale = false
    linkRequest('personal?offset=0&scope=' + scope)
      .then(async (response) => {
        const data = overviewSchema.parse(await response.json())
        if (stale) return
        setCounts(data.counts)
        delay(false)
        list((existing) => {
          const rows = new Map(existing.map((chat) => [chat.id, chat]))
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
  }, [revision, online, status, scope])
  useEffect(() => {
    let stale = false
    setStatus('busy')
    linkRequest('personal?offset=' + offset + '&scope=' + scope)
      .then(async (response) => {
        const data = overviewSchema.parse(await response.json())
        if (stale) return
        setCounts(data.counts)
        list((existing) => {
          const rows = new Map((offset ? existing : []).map((chat) => [chat.id, chat]))
          for (const chat of data.chats) rows.set(chat.id, chat)
          return [...rows.values()].sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0))
        })
        cursor(data.next)
        setStatus('ready')
      })
      .catch(() => {
        if (!stale) setStatus('failed')
      })
    return () => {
      stale = true
    }
  }, [offset, attempt, scope])
  useEffect(() => {
    const back = () => select(undefined)
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  function open(chat: Chat) {
    if (matchMedia('(max-width: 760px)').matches && !history.state?.thread)
      history.pushState({ thread: true }, '')
    select(chat)
  }
  function reload() {
    more(0)
    retry((n) => n + 1)
    refresh((n) => n + 1)
  }
  const shown = filterChats(chats, scope, query)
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
      <aside className="sidebar" aria-label={scope + ' chats'}>
        <div className="brand">
          <Button title="Manage device" aria-label="Manage device" onClick={close}>
            <ArrowLeft size={21} />
          </Button>
          <img src="/sift.svg" height="28" width="28" alt="" />
          Sift
          <Button
            className="ml-auto"
            title="New chat"
            aria-label="New chat"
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
        </div>
        <div className="tools">
          <label className="search">
            <Search size={18} />
            <input
              type="text"
              placeholder="Search loaded chats"
              aria-label="Search loaded chats"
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
          <ChatFilters active={scope} choose={choose} chats={chats} counts={counts} />
        </div>
        <div className="list">
          {shown.map((chat) => (
            <ChatRow
              key={chat.id}
              chat={chat}
              active={selected?.id === chat.id}
              open={() => open(chat)}
              readOnly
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
              {!shown.length && (
                <p className="notice">
                  {query
                    ? 'No matching chats loaded'
                    : scope === 'Groups'
                      ? 'No groups in the loaded history'
                      : scope === 'All'
                        ? 'No chats in the loaded history'
                        : 'No personal chats in the loaded history'}
                </p>
              )}
              {next !== null && (
                <div className="notice">
                  <button onClick={() => more(next)}>Load more chats</button>
                </div>
              )}
            </>
          )}
        </div>
        <div className="foot">
          <LockKeyhole size={15} />
          Spare account
          <span className="ml-auto">
            {!online
              ? 'Offline'
              : delayed
                ? 'Updates delayed'
                : updates.streaming
                  ? 'Live updates'
                  : 'Refreshing periodically'}
          </span>
        </div>
      </aside>
      {picking && (
        <NewChat
          online={online}
          close={() => pick(false)}
          open={(person) => {
            pick(false)
            search('')
            if (scope === 'Groups') choose('Personal')
            open(chats.find((chat) => chat.id === person.id) ?? person)
          }}
        />
      )}
      {selected ? (
        <Thread
          key={selected.id}
          chat={chats.find((chat) => chat.id === selected.id) ?? selected}
          history={loadHistory}
          viewed={viewed}
          revision={revision}
          groupRevision={updates.groupRevision + refreshCount}
          {...replies.forChat(selected.id)}
          reconcile={replies.reconcile}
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
          back={() => (history.state?.thread ? history.back() : select(undefined))}
        />
      ) : (
        <section className="welcome">
          <img src="/sift.svg" width="44" alt="" />
          {scope === 'Personal'
            ? 'Select a personal chat'
            : scope === 'Groups'
              ? 'Select a group'
              : 'Select a chat'}
        </section>
      )}
    </main>
  )
}
