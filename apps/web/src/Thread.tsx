import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowUp,
  CheckCheck,
  FileImage,
  Mic,
  Paperclip,
  Search,
  Smile,
  SmilePlus,
  Reply,
  X,
  Eye,
  EyeOff,
} from 'lucide-react'
import { DeliveryMark } from './DeliveryMark'
import { PhotoViewer } from './PhotoViewer'
import { PhotoButton } from './PhotoButton'
import { ReactionPicker } from './ReactionPicker'
import { useViewed } from './useViewed'
import {
  mergeMessages,
  attachmentLabel,
  quoteExcerpt,
  type Chat,
  type Message,
  type Page,
  type QuoteDraft,
  type Quote,
} from '@sift/shared'
import { api, dayLabel, time, Rejected } from './api'
import type { Pending } from './App'
import { Button, Modal } from './ui'
import { Avatar } from './Avatar'
import { SharedFile } from './SharedFile'
import { VoiceNote } from './VoiceNote'
import { useAttachment, uploadFile } from './Attachment'
import { sendReply } from './useReplies'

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
  history?: typeof api.history
  revision?: number
  reconcile?: (id: string, messages: Message[]) => void
  draft: string
  quote?: QuoteDraft
  setQuote?: (quote?: QuoteDraft) => void
  setDraft: (text: string) => void
  pending?: Pending
  setPending: (item?: Pending, expected?: string) => void
  sent: (msg: Message) => void
  onRead?: (chat: Chat) => void
  viewed?: (id: string, remaining: number) => void
}
function QuoteBlock({ quote, name }: { quote: Quote; name: string }) {
  return (
    <blockquote className="quote-block">
      <strong>
        {quote.from === 'me' ? 'You' : quote.from === 'them' ? name : 'Quoted message'}
      </strong>
      <span>{quote.text}</span>
    </blockquote>
  )
}
export function Thread(props: Props) {
  const { chat, online, back } = props
  const historyLoader = props.history ?? api.history
  const live = !!props.history
  const [enabled, enable] = useState(false)
  const group = live && chat.kind === 'group'
  const compose = live && (!enabled || group) ? undefined : props
  const { draft, pending, onRead, revision, reconcile } = props
  const [staleHistory, markStale] = useState(false)
  const received = useRef(revision)
  const [own, confirmOwn] = useState<Message[]>([])
  const submitting = useRef(false)
  const [page, setPage] = useState<Page>()
  const [failure, fail] = useState(false)
  const [busy, setBusy] = useState(true)
  const [attempt, retry] = useState(0)
  const [showArt, preview] = useState<(typeof images)[keyof typeof images]>()
  const [sharedFile, openFile] = useState<Extract<Message, { type: 'attachment' }>>()
  const [photoId, openPhoto] = useState<string>()
  const [reactingTo, chooseTarget] = useState<string>()
  const [touchRow, touch] = useState<string>()
  const target =
    page?.messages.find((m) => m.id === reactingTo && m.canReact) ??
    own.find((m) => m.id === reactingTo && m.canReact)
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
  const [receipts, allowReceipts] = useState(false)
  const [explain, showExplanation] = useState(false)
  const [voiceOpen, setVoiceOpen] = useState(false)
  const attachment = useAttachment(live && !!compose, !online || !page || !!pending || voiceOpen)
  const viewWarning = useViewed(
    log,
    chat,
    page,
    live &&
      !group &&
      online &&
      !busy &&
      !failure &&
      !staleHistory &&
      !attachment.open &&
      !voiceOpen &&
      !showArt &&
      !photoId &&
      !sharedFile &&
      !target &&
      !resend &&
      !pending &&
      !explain &&
      !own.length &&
      search === undefined,
    receipts,
    props.viewed,
  )

  useEffect(() => {
    let stale = false
    fail(false)
    setBusy(true)
    historyLoader(id)
      .then((data) => {
        if (stale) return
        bottom.current = true
        setPage(data)
        reconcile?.(id, data.messages)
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
  }, [id, attempt, historyLoader, reconcile])

  useEffect(() => {
    if (!live || busy || !online || !page || revision === received.current) return
    let stale = false
    void historyLoader(id)
      .then((data) => {
        if (stale) return
        received.current = revision
        markStale(false)
        reconcile?.(id, data.messages)
        const el = log.current
        if (el) bottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 75
        const head = data.messages[0]
        const overlap = head ? page.messages.findIndex((m) => m.id === head.id) : -1
        if (overlap > 0 && data.next) {
          setPage({
            ...page,
            messages: mergeMessages(page.messages.slice(0, overlap), data.messages),
          })
        } else setPage(data)
        confirmOwn((current) => unseenReplies(current, data.messages))
      })
      .catch(() => {
        if (!stale) {
          received.current = revision
          markStale(true)
        }
      })
    return () => {
      stale = true
    }
  }, [live, busy, online, page, revision, historyLoader, id, reconcile])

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
      live ||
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
  }, [page, online, id, latest, chat.unread, onRead, search, resend, showArt, live])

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
    if (submitting.current || !text.trim() || !online || !page || (!again && pending)) return
    submitting.current = true
    const request = { chatId: id, text: text.trim(), operationId: crypto.randomUUID() }
    const quote = again ? pending?.quote : props.quote
    if (!again) {
      setDraft('')
      props.setQuote?.()
    }
    pickEmoji(false)
    confirm(false)
    bottom.current = true
    setPending({ ...request, quote, state: 'sending' })
    try {
      const message = await (live
        ? sendReply({ ...request, replyTo: quote?.id })
        : api.send(request))
      if (quote && message.type === 'text') message.quote = { text: quote.text, from: quote.from }
      if (live) confirmOwn((current) => mergeMessages(current, [message]))
      sent(message)
      setPending(undefined, request.operationId)
    } catch (error) {
      setPending(
        { ...request, quote, state: error instanceof Rejected ? 'failed' : 'unknown' },
        request.operationId,
      )
    } finally {
      submitting.current = false
    }
  }
  async function sendAttachment(file: File, caption: string, voice?: true) {
    if (!live || !compose || !page || !online || pending || submitting.current) return
    const { setPending, sent } = compose
    const operationId = crypto.randomUUID()
    const quote = props.quote
    const item: Pending = {
      chatId: id,
      operationId,
      quote,
      attachment: true,
      voice,
      text: voice ? 'Voice note' : attachmentLabel(file.name, caption),
      state: 'sending',
    }
    submitting.current = true
    bottom.current = true
    pickEmoji(false)
    setPending(item)
    props.setQuote?.()
    try {
      const result = await uploadFile(
        { chatId: id, operationId, caption, name: file.name, replyTo: quote?.id, voice },
        file,
        (progress) => setPending({ ...item, progress }, operationId),
      )
      confirmOwn((current) => mergeMessages(current, [result]))
      sent(result)
      setPending(undefined, operationId)
    } catch (error) {
      setPending({ ...item, state: error instanceof Rejected ? 'failed' : 'unknown' }, operationId)
    } finally {
      submitting.current = false
    }
  }
  function unseenReplies(items: Message[], history: Message[]) {
    return items.filter(
      (item) =>
        !history.some(
          (m) => m.id === item.id || (item.operationId && m.operationId === item.operationId),
        ),
    )
  }
  const visible =
    page && own.length
      ? mergeMessages(page.messages, unseenReplies(own, page.messages))
      : page?.messages
  const results = visible?.filter((m) =>
    m.text.toLowerCase().includes((search ?? '').toLowerCase()),
  )
  function toggleSearch() {
    bottom.current = true
    find(search === undefined ? '' : undefined)
  }
  return (
    <section
      className="thread"
      {...(live ? attachment.handlers : {})}
      aria-label={'Chat with ' + chat.name}
      onPointerDownCapture={(event) => {
        if (event.pointerType !== 'mouse' && !(event.target as Element).closest('.row'))
          touch(undefined)
      }}
    >
      <header>
        <Button className="back" aria-label="Back to chats" onClick={back}>
          <ArrowLeft />
        </Button>
        <Avatar chat={chat} />
        <h1 className="truncate">{chat.name}</h1>
        {live && !group && (
          <Button
            className="ml-auto"
            title={receipts ? 'Stop marking texts as read in Sift' : 'Let Sift mark texts as read'}
            aria-label="Read receipts"
            aria-pressed={receipts}
            onClick={() => (receipts ? allowReceipts(false) : showExplanation(true))}
          >
            {receipts ? <Eye size={20} className="text-[var(--accent)]" /> : <EyeOff size={20} />}
          </Button>
        )}
        <Button
          className={live && !group ? '' : 'ml-auto'}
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
      {staleHistory && online && (
        <p className="notice" role="status">
          Updates delayed. Retrying…
        </p>
      )}
      {viewWarning && (
        <p className="notice" role="status">
          {viewWarning}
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
              page.earlierUnavailable &&
              page.messages.length > 0 && (
                <p className="notice">
                  {live && page.messages.length === 1
                    ? 'Only one message synced. Check your phone for earlier history.'
                    : 'Earlier history is unavailable'}
                </p>
              )
            ))}
          {results?.length === 0 && (
            <p className="notice">
              {search
                ? 'No matching messages'
                : !live
                  ? 'No messages yet'
                  : !group && !enabled && !chat.last
                    ? 'No messages synced. Enable replies to write a message.'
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
                  (touchRow === message.id ? ' touched' : '') +
                  (!separate && previous.from === message.from ? ' together' : '')
                }
                key={message.id}
                onPointerDown={(event) => {
                  if (event.pointerType !== 'mouse') touch(message.id)
                }}
              >
                {separate && <div className="day">{date}</div>}
                <div
                  data-bubble
                  className={
                    'bubble ' +
                    (photo ? 'art' : '') +
                    (live && !group && message.canReact ? ' can-react' : '')
                  }
                >
                  {message.sender && <strong>{message.sender}</strong>}
                  {message.type === 'text' && message.quote && (
                    <QuoteBlock quote={message.quote} name={chat.name} />
                  )}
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
                    ) : live && !group && message.file ? (
                      <>
                        <button
                          className="shared-file"
                          disabled={!online}
                          onClick={() => openFile(message)}
                        >
                          {message.voice ? <Mic size={18} /> : <Paperclip size={18} />}
                          <span className="min-w-0 truncate">
                            {message.voice ? 'Voice note' : message.file.name}
                          </span>
                          <small>{Math.ceil(message.file.size / 1024)} KiB</small>
                        </button>
                        {message.text.includes(' · ') &&
                          message.text.slice(message.text.indexOf(' · ') + 3) !==
                            message.file.name && (
                            <span>{message.text.slice(message.text.indexOf(' · ') + 3)}</span>
                          )}
                      </>
                    ) : live && !group && message.canViewPhoto ? (
                      <>
                        <PhotoButton
                          preview={message.preview}
                          online={online}
                          open={() => openPhoto(message.id)}
                        />
                        {message.text !== 'Photo' && (
                          <span>{message.text.replace(/^Photo · /, '')}</span>
                        )}
                      </>
                    ) : (
                      <span className="flex items-center gap-2">
                        <FileImage size={18} />
                        {message.text}
                        {message.from === 'me' && message.operationId ? '' : ' · Unavailable'}
                      </span>
                    )
                  ) : (
                    message.text
                  )}
                  <time>
                    {time(message.at)}
                    {live && !group && message.from === 'me' && (
                      <DeliveryMark value={message.delivery} />
                    )}
                    {!live && message.from === 'me' && (
                      <CheckCheck size={16} aria-label="Sent in mock" />
                    )}
                  </time>
                  {live && !group && message.canReact && (
                    <span className="row-actions">
                      <button
                        className="react-button"
                        aria-label="React to message"
                        title="React to message"
                        disabled={!online}
                        onClick={() => chooseTarget(message.id)}
                      >
                        <SmilePlus size={18} />
                      </button>
                      {message.type === 'text' && message.canQuote && (
                        <button
                          className="react-button"
                          title="Reply to message"
                          aria-label="Reply to message"
                          onClick={() => {
                            props.setQuote?.({
                              id: message.id,
                              from: message.from,
                              text: quoteExcerpt(message.text),
                            })
                            touch(undefined)
                            pickEmoji(false)
                            composer.current?.focus()
                          }}
                        >
                          <Reply size={18} />
                        </button>
                      )}
                    </span>
                  )}
                </div>
                {live && !group && (message.reaction || message.myReaction) && (
                  <div className="reaction">
                    {message.reaction && (
                      <span role="img" aria-label={chat.name + ' reacted ' + message.reaction}>
                        {message.reaction}
                      </span>
                    )}
                    {message.myReaction && (
                      <span
                        className="own-reaction"
                        role="img"
                        aria-label={'You reacted ' + message.myReaction}
                      >
                        {message.myReaction} <small>You</small>
                      </span>
                    )}
                  </div>
                )}
              </div>
            )
          })}
          {pending && (
            <div className="row me">
              <div className="bubble">
                {pending.quote && <QuoteBlock quote={pending.quote} name={chat.name} />}
                {pending.text}
                <div className="delivery" role="status">
                  {pending.state === 'sending'
                    ? pending.attachment && pending.progress !== undefined && pending.progress < 100
                      ? 'Uploading ' + pending.progress + '%'
                      : 'Sending…'
                    : pending.state === 'unknown'
                      ? 'Delivery unknown'
                      : pending.voice
                        ? 'Voice note rejected. Record a new note to try again.'
                        : pending.attachment
                          ? 'File rejected. Check format and size.'
                          : 'Send failed'}
                  {compose && pending.state !== 'sending' && (
                    <>
                      {pending.attachment ? (
                        pending.state === 'unknown' && (
                          <span>
                            {pending.voice
                              ? 'Check WhatsApp before recording again.'
                              : 'Check WhatsApp before attaching again.'}
                          </span>
                        )
                      ) : (
                        <button disabled={!online} onClick={() => confirm(true)}>
                          Resend
                        </button>
                      )}
                      <button onClick={() => compose?.setPending()}>Dismiss</button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      {live && !group && props.quote && (
        <div className="quote-draft" aria-label="Replying to" role="group">
          <Reply size={18} aria-hidden="true" />
          <QuoteBlock quote={props.quote} name={chat.name} />
          <Button
            aria-label="Cancel reply"
            onClick={() => {
              props.setQuote?.()
              composer.current?.focus()
            }}
          >
            <X size={18} />
          </Button>
        </div>
      )}
      {compose ? (
        <div className="composer-area">
          {live && (
            <div className="text-xs text-center pb-2 text-[var(--quiet)]">
              Sending from your spare WhatsApp account
            </div>
          )}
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
            {attachment.picker}
            <Button aria-label="Emoji" aria-expanded={emoji} onClick={() => pickEmoji(!emoji)}>
              <Smile size={23} />
            </Button>
            <textarea
              rows={1}
              maxLength={4096}
              aria-label="Message"
              placeholder={live ? 'Reply on WhatsApp…' : 'Write a message…'}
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
                if (e.key === 'Escape') {
                  if (emoji) pickEmoji(false)
                  else props.setQuote?.()
                }
              }}
            />
            {live && !draft.trim() ? (
              <Button
                className="send"
                variant="default"
                title="Record voice note"
                aria-label="Record voice note"
                disabled={!online || !!pending || !page}
                onClick={() => {
                  pickEmoji(false)
                  setVoiceOpen(true)
                }}
              >
                <Mic size={22} />
              </Button>
            ) : (
              <Button
                className="send"
                aria-label="Send message"
                variant="default"
                disabled={!online || !draft.trim() || !!pending || !page}
                onClick={() => void send(draft)}
              >
                <ArrowUp size={23} strokeWidth={2.3} />
              </Button>
            )}
          </div>
        </div>
      ) : group ? (
        <div className="foot justify-center">Group · Read only · No read receipts</div>
      ) : (
        <div className="foot">
          {receipts ? 'Marking texts as read' : 'Read only · No read receipts'}{' '}
          <button
            className="ml-auto font-semibold"
            disabled={!online || busy}
            onClick={() => {
              enable(true)
              requestAnimationFrame(() => composer.current?.focus())
            }}
          >
            Enable replies
          </button>
        </div>
      )}
      {attachment.review(chat.name, !!props.quote, sendAttachment)}
      {voiceOpen && live && compose && (
        <VoiceNote
          name={chat.name}
          quoted={!!props.quote}
          disabled={!online || !page || !!pending}
          close={() => setVoiceOpen(false)}
          send={(file) => {
            setVoiceOpen(false)
            void sendAttachment(file, '', true)
          }}
        />
      )}
      {explain && (
        <Modal title="Mark texts as read in Sift?" onClose={() => showExplanation(false)}>
          <p>
            Sift will ask WhatsApp to mark visible incoming texts as read. This may update your
            phone and show the sender that you read them, depending on your WhatsApp privacy
            settings.
          </p>
          <p className="mt-3">
            This controls Sift only. Your WhatsApp settings stay the same. Sift only marks fully
            visible texts while focused at the newest message and stops when you leave this chat.
          </p>
          <button
            className="confirm"
            onClick={() => {
              showExplanation(false)
              allowReceipts(true)
            }}
          >
            Enable for this chat
          </button>
        </Modal>
      )}
      {target && !group && live && (
        <ReactionPicker
          message={target}
          enableReplies={enabled ? undefined : () => enable(true)}
          online={online}
          close={() => chooseTarget(undefined)}
          changed={(reaction) => {
            const update = (m: Message) =>
              m.id === target.id ? { ...m, myReaction: reaction || undefined } : m
            confirmOwn((current) => current.map(update))
            setPage((current) => current && { ...current, messages: current.messages.map(update) })
          }}
        />
      )}
      {sharedFile?.file && (
        <SharedFile
          chatId={id}
          messageId={sharedFile.id}
          file={sharedFile.file}
          close={() => openFile(undefined)}
        />
      )}
      {photoId && (
        <PhotoViewer chatId={id} messageId={photoId} close={() => openPhoto(undefined)} />
      )}
      {showArt && (
        <Modal title={showArt.title} onClose={() => preview(undefined)}>
          <img src={showArt.src} alt={showArt.alt} />
        </Modal>
      )}
      {resend && pending && (
        <Modal title="Send this message again?" onClose={() => confirm(false)}>
          {pending.quote && <QuoteBlock quote={pending.quote} name={chat.name} />}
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
