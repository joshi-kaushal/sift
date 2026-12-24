import { Demo } from './demo'
import { memo, useContext, useEffect, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { overviewSchema, searchMessages, searchPage, type Chat } from '@sift/shared'
import { api, dayLabel, time } from './api'
import { linkRequest } from './linkRequest'
import { Button } from './ui'

export type SearchTarget = { term: string; id: string; depth: number }
type Task = { chat: Chat; before?: string; depth: number }
type Hit = { chat: Chat; at: number; text: string } & SearchTarget

export const Highlight = memo(function Highlight({ text, term }: { text: string; term: string }) {
  if (!term || !text.toLowerCase().includes(term.toLowerCase())) return text
  const literal = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return text
    .split(new RegExp('(' + literal + ')', 'iu'))
    .map((part, index) => (index % 2 ? <mark key={index}>{part}</mark> : part))
})

// Keep the queue in this search only. Editing the query or leaving the inbox discards it.
export function MessageSearch({
  term,
  mock,
  archived = false,
  open,
}: {
  term: string
  mock?: Chat[]
  archived?: boolean
  open: (chat: Chat, target: SearchTarget) => void
}) {
  const inbox = useContext(Demo) ?? api
  const [hits, show] = useState<Hit[]>([])
  const [partial, warn] = useState(false)
  const [state, setState] = useState<'idle' | 'working' | 'failed' | 'more' | 'done'>('idle')
  const controller = useRef<AbortController | null>(null)
  const queue = useRef<Task[]>([])
  const offset = useRef<number | null>(0)
  const seen = useRef(new Set<string>())
  const matches = useRef(new Set<string>())
  useEffect(() => () => controller.current?.abort(), [])
  if (!term) return null
  if (term.length > 128)
    return <p className="notice">Use up to 128 characters to search messages.</p>
  async function scan() {
    if (controller.current) return
    const job = new AbortController()
    const signal = job.signal
    controller.current = job
    setState('working')
    try {
      const tasks = queue.current
      let remaining = 30
      let count = 0
      // Prefer recent messages across every chat before going deeper in history.
      while (remaining > 0 && count < 50) {
        if (offset.current !== null && (!tasks.length || tasks[0].depth > 0)) {
          const page = mock
            ? { chats: mock, next: null }
            : overviewSchema.parse(
                await (
                  await linkRequest(
                    'personal?scope=All&offset=' +
                      offset.current +
                      (archived ? '&archived=true' : ''),
                    undefined,
                    signal,
                  )
                ).json(),
              )
          if (signal.aborted) return
          offset.current = page.next
          const fresh: Task[] = []
          for (const chat of page.chats) {
            if (seen.current.has(chat.id)) continue
            seen.current.add(chat.id)
            fresh.push({ chat, depth: 0 })
          }
          tasks.unshift(...fresh)
          if (!fresh.length && page.next !== null) {
            remaining -= 3
            continue
          }
        }
        if (!tasks.length) break
        const batch = tasks.slice(0, Math.min(3, remaining))
        const pages = mock
          ? await Promise.all(
              batch.map(async (task) =>
                searchMessages(await inbox.history(task.chat.id, task.before), term),
              ),
            )
          : searchPage
              .nullable()
              .array()
              .length(batch.length)
              .parse(
                await (
                  await linkRequest(
                    'search',
                    { term, pages: batch.map(({ chat, before }) => ({ chatId: chat.id, before })) },
                    signal,
                  )
                ).json(),
              )
        if (signal.aborted) return
        tasks.splice(0, batch.length)
        remaining -= batch.length
        const found: Hit[] = []
        pages.forEach((page, i) => {
          if (!page) {
            warn(true)
            return
          }
          const { hits, next } = page
          const { chat, depth, before } = batch[i]
          if (next && next !== before) tasks.push({ chat, before: next, depth: depth + 1 })
          for (const hit of hits) {
            const key = JSON.stringify([chat.id, hit.id])
            if (matches.current.has(key)) continue
            matches.current.add(key)
            found.push({ ...hit, term, chat, depth })
          }
        })
        count += found.length
        if (found.length) show((old) => [...old, ...found].sort((a, b) => b.at - a.at))
      }
      setState(tasks.length || offset.current !== null ? 'more' : 'done')
    } catch {
      if (!signal.aborted) setState('failed')
    } finally {
      if (controller.current === job) controller.current = null
    }
  }
  const label = archived ? 'Search archived messages' : 'Search messages in all chats'
  if (state === 'idle')
    return (
      <button className="search-all" onClick={() => void scan()}>
        <Search size={17} />
        {label}
      </button>
    )
  return (
    <section className="message-hits" aria-label="Message results">
      <div className="flex items-center justify-between pl-3">
        <strong>
          {archived ? 'Archived messages' : 'All chats'} · {hits.length}
        </strong>
        <Button
          aria-label="Close message results"
          onClick={() => {
            controller.current?.abort()
            controller.current = null
            queue.current = []
            seen.current.clear()
            matches.current.clear()
            offset.current = 0
            show([])
            warn(false)
            setState('idle')
          }}
        >
          <X size={17} />
        </Button>
      </div>
      {partial && (
        <p role="alert" className="notice">
          Some chats couldn’t be searched. Results are incomplete.
        </p>
      )}
      {hits.map((hit) => (
        <button
          className="message-hit"
          key={JSON.stringify([hit.chat.id, hit.id])}
          onClick={() => open(hit.chat, { id: hit.id, term, depth: hit.depth })}
        >
          <span className="flex justify-between items-baseline gap-2">
            <strong className="truncate" dir="auto">
              {hit.chat.name}
            </strong>
            <small className="shrink-0">
              {dayLabel(hit.at)} · {time(hit.at)}
            </small>
          </span>
          <span className="line-clamp-2" dir="auto">
            <Highlight text={hit.text} term={term} />
          </span>
        </button>
      ))}
      {state === 'working' ? (
        <p className="notice" role="status">
          Searching synced messages…
        </p>
      ) : state === 'done' ? (
        <p className="notice" role="status">
          {partial
            ? 'End of available results'
            : hits.length
              ? 'End of synced messages'
              : 'No matching synced messages'}
        </p>
      ) : (
        <button className="search-all" onClick={() => void scan()}>
          {state === 'failed' ? 'Search interrupted · Retry' : 'Search more messages'}
        </button>
      )}
    </section>
  )
}
