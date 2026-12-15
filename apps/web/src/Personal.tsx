import { useEffect, useState } from 'react'
import { ArrowLeft, RefreshCw, Search, X, LockKeyhole } from 'lucide-react'
import { overviewSchema, pageSchema, type Chat } from '@sift/shared'
import { Button } from './ui'
import { ChatRow, filterChats } from './App'
import { Thread } from './Thread'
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
  const updates = useChanges()
  const online = connected && updates.online
  const [chats, list] = useState<Chat[]>([])
  const [offset, more] = useState(0)
  const [next, cursor] = useState<number | null>(null)
  const [attempt, retry] = useState(0)
  const [status, setStatus] = useState<'busy' | 'ready' | 'failed'>('busy')
  const [query, search] = useState('')
  const [selected, select] = useState<Chat>()
  const [refreshCount, refresh] = useState(0)
  const revision = updates.revision + refreshCount
  const [delayed, delay] = useState(false)
  useEffect(() => {
    if (!revision || !online || status === 'busy') return
    let stale = false
    linkRequest('personal?offset=0')
      .then(async (response) => {
        const data = overviewSchema.parse(await response.json())
        if (stale) return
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
  }, [revision, online, status])
  useEffect(() => {
    let stale = false
    setStatus('busy')
    linkRequest('personal?offset=' + offset)
      .then(async (response) => {
        const data = overviewSchema.parse(await response.json())
        if (stale) return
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
  }, [offset, attempt])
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
  const shown = filterChats(chats, 'Personal', query)
  return (
    <main className={'shell ' + (selected ? 'selected' : '')}>
      <aside className="sidebar" aria-label="Personal chats">
        <div className="brand">
          <Button title="Manage device" aria-label="Manage device" onClick={close}>
            <ArrowLeft size={21} />
          </Button>
          Personal
          <Button
            className="ml-auto"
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
                  {query ? 'No matching chats loaded' : 'No personal chats in the loaded history'}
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
      {selected ? (
        <Thread
          key={selected.id}
          chat={selected}
          history={loadHistory}
          revision={revision}
          {...replies.forChat(selected.id)}
          reconcile={replies.reconcile}
          sent={(message) => {
            list((existing) =>
              existing
                .map((chat) => (chat.id === message.chatId ? { ...chat, last: message } : chat))
                .sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0)),
            )
            refresh((n) => n + 1)
          }}
          online={online}
          back={() => (history.state?.thread ? history.back() : select(undefined))}
        />
      ) : (
        <section className="welcome">
          <img src="/sift.svg" width="44" alt="" />
          Select a personal chat
        </section>
      )}
    </main>
  )
}
