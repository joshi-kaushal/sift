import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowUp, CheckCheck, FileImage, Search, Smile, X } from 'lucide-react'
import { mergeMessages, type Chat, type Message, type Page } from '@sift/shared'
import { api, dayLabel, time, Rejected } from './api'
import type { Pending } from './App'
import { Button, Modal } from './ui'
import { Avatar } from './Avatar'

const images = {
  alpine: {
    src: '/lake.svg',
    title: 'Alpine lake print',
    alt: 'A cabin among pine trees beside a lake at sunset',
    width: 680,
    height: 380,
  },
  beach: {
    src: '/beach.jpg',
    title: 'Photo from Eli Parker',
    alt: 'A golden retriever puppy playing on the beach',
    width: 1200,
    height: 800,
  },
}

type Props = {
  chat: Chat
  online: boolean
  back: () => void
} & (
  | {
      history: typeof api.history
      refresh: () => void
    }
  | {
      history?: never
      draft: string
      setDraft: (text: string) => void
      pending?: Pending
      setPending: (item?: Pending) => void
      sent: (msg: Message) => void
      onRead: (chat: Chat) => void
    }
)
export function Thread(props: Props) {
  const { chat, online, back } = props
  const historyLoader = props.history ?? api.history
  const compose = props.history ? undefined : props
  const { draft = '', pending, onRead } = compose ?? {}
  const [page, setPage] = useState<Page>()
  const [failure, fail] = useState(false)
  const [busy, setBusy] = useState(true)
  const [attempt, retry] = useState(0)
  const [showArt, preview] = useState<(typeof images)[keyof typeof images]>()
  const [failedImage, setFailedImage] = useState<string>()
  const [emoji, pickEmoji] = useState(false)
  const [search, find] = useState<string>()
  const [resend, confirm] = useState(false)
  const log = useRef<HTMLDivElement>(null)
  const composer = useRef<HTMLTextAreaElement>(null)
  const anchor = useRef<{ node: HTMLElement; top: number } | undefined>(undefined)
  const bottom = useRef(true)
  const id = chat.id
  const latest = chat.last

  useEffect(() => {
    let stale = false
    fail(false)
    setBusy(true)
    historyLoader(id)
      .then((data) => {
        if (stale) return
        bottom.current = true
        setPage(data)
      })
      .catch(() => {
        if (!stale) fail(true)
      })
      .finally(() => {
        if (!stale) setBusy(false)
      })
    return () => {
      stale = true
    }
  }, [id, attempt, historyLoader])

  useEffect(() => {
    if (!props.history && latest?.from === 'me')
      setPage((p) => {
        if (!p || p.messages.some((m) => m.id === latest.id)) return p
        bottom.current = true
        return { ...p, messages: mergeMessages(p.messages, [latest]) }
      })
  }, [latest, props.history])
  useLayoutEffect(() => {
    const el = log.current
    if (!el || !page) return
    if (anchor.current) {
      const { node, top } = anchor.current
      if (node.isConnected) el.scrollTop += node.getBoundingClientRect().top - top
    } else if (bottom.current && search === undefined) el.scrollTop = el.scrollHeight
    anchor.current = undefined
    bottom.current = false
  }, [page, search, pending])

  useLayoutEffect(() => {
    const el = composer.current
    if (el) {
      el.style.height = 'auto'
      el.style.height = el.scrollHeight + 'px'
    }
  }, [draft])

  useEffect(() => {
    const el = log.current
    if (
      !onRead ||
      !el ||
      !page ||
      !online ||
      search !== undefined ||
      !chat.unread ||
      showArt ||
      resend
    )
      return
    const messages = page.messages
    const nodes = el.querySelectorAll<HTMLElement>('[data-bubble]')
    const seen = new Set<string>()
    let stopped = false
    function check() {
      if (
        stopped ||
        !el ||
        !document.hasFocus() ||
        document.hidden ||
        document.querySelector('[role=dialog]')
      )
        return
      const bounds = el.getBoundingClientRect()
      let atEnd = false
      nodes.forEach((node, i) => {
        const rect = node.getBoundingClientRect()
        if (rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1) {
          if (messages[i].from === 'them') seen.add(messages[i].id)
          if (messages[i].id === latest?.id) atEnd = true
        }
      })
      if (!atEnd || !seen.size) return
      const ids = [...seen]
      seen.clear()
      api
        .read(id, ids)
        .then((result) => {
          if (!stopped) onRead?.(result)
        })
        .catch(() => {
          /* Keep the count until a confirmed read. */
        })
    }
    const observer = new IntersectionObserver(check, { root: el, threshold: 1 })
    nodes.forEach((n) => observer.observe(n))
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      stopped = true
      observer.disconnect()
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [page, online, id, latest, chat.unread, onRead, search, resend, showArt])

  async function older() {
    if (!page?.next || busy || !online) return
    const first = log.current?.querySelector<HTMLElement>('[data-bubble]')
    const top = first?.getBoundingClientRect().top
    const initialScroll = log.current?.scrollTop ?? 0
    setBusy(true)
    fail(false)
    try {
      const chunk = await historyLoader(id, page.next)
      if (first && top !== undefined) {
        anchor.current = { node: first, top: top + initialScroll - (log.current?.scrollTop ?? 0) }
      }
      setPage((p) => ({ ...chunk, messages: mergeMessages(chunk.messages, p?.messages ?? []) }))
    } catch {
      fail(true)
    } finally {
      setBusy(false)
    }
  }
  async function send(text: string, again = false) {
    if (!compose) return
    const { setDraft, setPending, sent } = compose
    if (!text.trim() || !online || !page || (!again && pending)) return
    const request = { chatId: id, text: text.trim(), operationId: crypto.randomUUID() }
    if (!again) setDraft('')
    pickEmoji(false)
    confirm(false)
    bottom.current = true
    setPending({ ...request, state: 'sending' })
    try {
      const message = await api.send(request)
      sent(message)
      setPending()
    } catch (error) {
      setPending({ ...request, state: error instanceof Rejected ? 'failed' : 'unknown' })
    }
  }
  const results = page?.messages.filter((m) =>
    m.text.toLowerCase().includes((search ?? '').toLowerCase()),
  )
  function toggleSearch() {
    bottom.current = true
    find(search === undefined ? '' : undefined)
  }
  return (
    <section className="thread" aria-label={'Chat with ' + chat.name}>
      <header>
        <Button className="back" aria-label="Back to chats" onClick={back}>
          <ArrowLeft />
        </Button>
        <Avatar chat={chat} />
        <h1 className="truncate">{chat.name}</h1>
        <Button
          className="ml-auto"
          title="Search loaded messages"
          aria-label="Search loaded messages"
          onClick={toggleSearch}
        >
          {search !== undefined ? <X size={21} /> : <Search size={21} />}
        </Button>
      </header>
      {search !== undefined && (
        <label className="search in-thread">
          <Search size={16} />
          <input
            autoFocus
            placeholder="Search loaded messages"
            value={search}
            onChange={(e) => find(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') toggleSearch()
            }}
          />
        </label>
      )}
      {!online && (
        <p className="notice" role="status">
          {compose ? 'Offline · You can still draft a message' : 'Offline'}
        </p>
      )}
      <div
        ref={log}
        className="log"
        onScroll={(e) => {
          if (e.currentTarget.scrollTop < 25 && !failure && search === undefined) void older()
        }}
      >
        <div className="conversation">
          {busy && (
            <p className="notice" role="status">
              Loading messages…
            </p>
          )}
          {failure && (
            <p className="notice" role="alert">
              Couldn’t load messages.{' '}
              <button onClick={() => (page ? void older() : retry((x) => x + 1))}>Retry</button>
            </p>
          )}
          {page &&
            search === undefined &&
            !failure &&
            !busy &&
            (page.next ? (
              <button className="older" disabled={!online} onClick={older}>
                Load earlier messages
              </button>
            ) : (
              page.earlierUnavailable && <p className="notice">Earlier history is unavailable</p>
            ))}
          {results?.length === 0 && (
            <p className="notice">
              {search
                ? 'No matching messages'
                : compose
                  ? 'No messages yet'
                  : 'No messages available in this history'}
            </p>
          )}
          {results?.map((message, index) => {
            const date = dayLabel(message.at)
            const previous = results[index - 1]
            const photo =
              message.type === 'attachment' && message.art && message.id !== failedImage
                ? images[message.art]
                : undefined
            const separate = !previous || dayLabel(previous.at) !== date
            return (
              <div
                className={
                  'row ' +
                  message.from +
                  (!separate && previous.from === message.from ? ' together' : '')
                }
                key={message.id}
              >
                {separate && <div className="day">{date}</div>}
                <div data-bubble className={'bubble ' + (photo ? 'art' : '')}>
                  {message.sender && <strong>{message.sender}</strong>}
                  {message.type === 'attachment' ? (
                    photo ? (
                      <button onClick={() => preview(photo)} aria-label={'Enlarge ' + photo.title}>
                        <img
                          src={photo.src}
                          width={photo.width}
                          height={photo.height}
                          alt={photo.alt}
                          onError={() => setFailedImage(message.id)}
                        />
                      </button>
                    ) : (
                      <span className="flex items-center gap-2">
                        <FileImage size={18} />
                        {message.text} · Unavailable
                      </span>
                    )
                  ) : (
                    message.text
                  )}
                  <time>
                    {time(message.at)}
                    {compose && message.from === 'me' && (
                      <CheckCheck size={16} aria-label="Sent in mock" />
                    )}
                  </time>
                </div>
              </div>
            )
          })}
          {pending && (
            <div className="row me">
              <div className="bubble">
                {pending.text}
                <div className="delivery" role="status">
                  {pending.state === 'sending'
                    ? 'Sending…'
                    : pending.state === 'unknown'
                      ? 'Delivery unknown'
                      : 'Send failed'}
                  {pending.state !== 'sending' && (
                    <>
                      <button disabled={!online} onClick={() => confirm(true)}>
                        Resend
                      </button>
                      <button onClick={() => compose?.setPending()}>Dismiss</button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      {compose ? (
        <div className="composer-area">
          {emoji && (
            <div className="emojis">
              {['😀', '😂', '🥹', '😍', '❤️', '👍', '🙌', '✨', '🔥', '🌞', '👋', '🎉'].map(
                (value) => (
                  <button
                    key={value}
                    onClick={() => {
                      if (draft.length + value.length <= 4096) compose.setDraft(draft + value)
                      pickEmoji(false)
                      composer.current?.focus()
                    }}
                  >
                    {value}
                  </button>
                ),
              )}
            </div>
          )}
          <div className="composer">
            <Button aria-label="Emoji" aria-expanded={emoji} onClick={() => pickEmoji(!emoji)}>
              <Smile size={23} />
            </Button>
            <textarea
              rows={1}
              maxLength={4096}
              aria-label="Message"
              placeholder="Write a message…"
              ref={composer}
              value={draft}
              onChange={(e) => compose.setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === 'Enter' &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing &&
                  !matchMedia('(pointer: coarse)').matches
                ) {
                  e.preventDefault()
                  void send(draft)
                }
                if (e.key === 'Escape') pickEmoji(false)
              }}
            />
            <Button
              className="send"
              aria-label="Send message"
              variant="default"
              disabled={!online || !draft.trim() || !!pending || !page}
              onClick={() => void send(draft)}
            >
              <ArrowUp size={23} strokeWidth={2.3} />
            </Button>
          </div>
        </div>
      ) : (
        <div className="foot">
          Read only · No read receipts{' '}
          <button
            className="ml-auto font-semibold"
            disabled={!online || busy}
            onClick={props.history ? props.refresh : undefined}
          >
            Refresh
          </button>
        </div>
      )}
      {showArt && (
        <Modal title={showArt.title} onClose={() => preview(undefined)}>
          <img src={showArt.src} alt={showArt.alt} />
        </Modal>
      )}
      {resend && pending && (
        <Modal title="Send this message again?" onClose={() => confirm(false)}>
          <p>The first message may already have arrived. Sending again could create a duplicate.</p>
          <button
            className="confirm"
            disabled={!online}
            onClick={() => void send(pending.text, true)}
          >
            Send again
          </button>
        </Modal>
      )}
    </section>
  )
}
