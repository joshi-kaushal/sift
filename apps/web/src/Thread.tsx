import { ConversationRows, photoGroup } from './ConversationRows'
import { EmojiPalette } from './EmojiPalette'
import { useQuoteJump } from './useQuoteJump'
import {
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Demo, demoSendLimit } from './demo'
import { Formatted, Highlight } from './Formatted'
import { type SearchTarget } from './MessageSearch'
import { ReadPrivacy } from './readPrivacy'
import { ReadControls } from './Settings'
import {
  ArrowLeft,
  ArrowUp,
  ChevronUp,
  ChevronDown,
  CheckCheck,
  CircleDashed,
  FileImage,
  Users,
  Mic,
  Paperclip,
  Search,
  Smile,
  SmilePlus,
  Ellipsis,
  Reply,
  X,
  Eye,
  EyeOff,
} from 'lucide-react'
import { DeliveryMark } from './DeliveryMark'
import { PhotoViewer } from './PhotoViewer'
import { PhotoButton } from './PhotoButton'
import { Sticker } from './Sticker'
import { ReactionPicker } from './ReactionPicker'
import { useShortcuts } from './shortcuts'
import { MessageActions } from './MessageActions'
import { useViewed } from './useViewed'
import {
  mergeMessages,
  messageOptions,
  attachmentLabel,
  quoteExcerpt,
  type Chat,
  type ChatCounts,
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
import { GroupPanel, GroupReactions, MentionText, useGroup, useMentionPicker } from './Group'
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
  forwarded: (chat: Chat) => void
  initialSearch?: SearchTarget
  online: boolean
  back: (focusList?: boolean) => void
  history?: typeof api.history
  revision?: number
  groupRevision?: number
  reconcile?: (id: string, messages: Message[]) => void
  draft: string
  quote?: QuoteDraft
  setQuote?: (quote?: QuoteDraft) => void
  setDraft: (text: string, member?: string) => void
  mentions?: string[]
  pending?: Pending
  setPending: (item?: Pending, expected?: string) => void
  sent: (msg: Message) => void
  changed?: (msg: Message) => void
  onRead?: (chat: Chat) => void
  viewed?: (id: string, remaining: number, counts?: ChatCounts) => void
}
function QuoteBlock({ quote, name, jump }: { quote: Quote; name: string; jump?: () => void }) {
  if (quote.kind) {
    const Icon = quote.kind === 'status' ? CircleDashed : EyeOff
    return (
      <blockquote className="quote-block">
        <strong className="reply-kind">
          <Icon size={15} className="mr-1 inline" aria-hidden /> {quote.text}
        </strong>
      </blockquote>
    )
  }
  const body = (
    <>
      <strong>
        {quote.from === 'me'
          ? 'You'
          : quote.from === 'them'
            ? (quote.sender ?? name)
            : 'Quoted message'}
      </strong>
      <span>
        <Formatted text={quote.text} />
      </span>
    </>
  )
  return jump ? (
    <blockquote>
      <button
        type="button"
        className="quote-block quote-link"
        aria-label={'Go to original: ' + quote.text}
        onClick={jump}
      >
        {body}
      </button>
    </blockquote>
  ) : (
    <blockquote className="quote-block">{body}</blockquote>
  )
}
function DemoFile({
  file,
  src,
  voice,
  text,
}: {
  file: { mime: string; name: string }
  src?: string
  voice?: boolean
  text: string
}) {
  if (!src) return <>File unavailable</>
  const kind = file.mime.split('/')[0]
  return (
    <div className="demo-file">
      {kind === 'audio' ? (
        <audio
          aria-label={voice ? 'Voice note' : file.name}
          controls
          preload="metadata"
          src={src}
        />
      ) : kind === 'video' ? (
        <video playsInline preload="metadata" controls src={src} aria-label={file.name} />
      ) : kind === 'image' ? (
        <img src={src} alt={file.name} />
      ) : null}
      {!voice && (
        <a href={src} download={file.name} className="underline" title="Save a local copy">
          {text}
        </a>
      )}
    </div>
  )
}

export function Thread(props: Props) {
  const { chat, online, back } = props
  const demo = useContext(Demo)
  const inbox = demo ?? api
  const historyLoader = props.history ?? inbox.history
  const live = !!props.history
  const group = live && chat.kind === 'group'
  const { draft, pending, onRead, revision, reconcile } = props
  const [staleHistory, markStale] = useState(false)
  const received = useRef(revision)
  const [own, confirmOwn] = useState<Message[]>([])
  const submitting = useRef(false)
  const [page, setPage] = useState<Page>()
  const [openingCount] = useState(props.initialSearch ? 0 : demo ? chat.unread : chat.newInSift)
  const [divider, setDivider] = useState<{ id: string; count: number; partial: boolean }>()
  const jumpToDivider = useRef(false)
  const [failure, fail] = useState(false)
  const [busy, setBusy] = useState(true)
  const [attempt, retry] = useState(0)
  const [showArt, preview] = useState<(typeof images)[keyof typeof images]>()
  const [sharedFile, openFile] = useState<Extract<Message, { type: 'attachment' }>>()
  const [photoId, openPhoto] = useState<string>()
  const [reactingTo, chooseTarget] = useState<string>()
  const [actionAnchor, anchorActions] = useState<HTMLElement>()
  const [actionTarget, showActions] = useState<Message>()
  const [touchRow, touch] = useState<string>()
  const target =
    page?.messages.find((m) => m.id === reactingTo && m.canReact) ??
    own.find((m) => m.id === reactingTo && m.canReact)
  const [failedImage, setFailedImage] = useState<string>()
  const [emoji, pickEmoji] = useState(false)
  const [range, setRange] = useState([0, 0])
  const emojiBox = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!emoji) return
    const outside = (event: PointerEvent) => {
      if (
        event.target instanceof Element &&
        !emojiBox.current?.contains(event.target) &&
        !event.target.closest('[aria-label="Emoji"]')
      )
        pickEmoji(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [emoji])
  const [search, find] = useState(props.initialSearch?.term)
  const [selectedMatch, selectMatch] = useState(props.initialSearch?.id)
  const remaining = useRef(props.initialSearch?.depth ?? 0)
  useLayoutEffect(() => {
    if (!props.initialSearch) return
    const { term, id, depth } = props.initialSearch
    find(term)
    selectMatch(id)
    remaining.current = depth
  }, [props.initialSearch])
  const [resend, confirm] = useState(false)
  const log = useRef<HTMLDivElement>(null)
  const composer = useRef<HTMLTextAreaElement>(null)
  const anchor = useRef<{ id: string; top: number } | undefined>(undefined)
  const bottom = useRef(true)
  const id = chat.id
  const latest = chat.last
  const privacy = useContext(ReadPrivacy)
  const kind = group ? 'group' : 'personal'
  const receipts = !!privacy?.reads?.[kind] && !privacy.saving && privacy.failed?.kind !== kind
  const [explain, showExplanation] = useState(false)
  const [voiceOpen, setVoiceOpen] = useState(false)
  const details = useGroup(id, group && online && !!page, props.groupRevision, page?.messages)
  const picker = useMentionPicker(details.people, draft, props.mentions, props.setDraft, composer)
  const writable = !group || (!!details.info?.canPost && !details.failed)
  // A keyed thread gets one chance to focus, after group posting rights are known.
  const opened = useRef(!!props.initialSearch)
  useLayoutEffect(() => {
    const field = composer.current
    if (!writable || opened.current || !field) return
    opened.current = true
    if (
      !matchMedia('(min-width: 761px) and (pointer: fine)').matches ||
      document.hidden ||
      document.querySelector('[role="dialog"]') ||
      document.activeElement?.matches('input, textarea')
    )
      return
    field.focus({ preventScroll: true })
    field.setSelectionRange(field.value.length, field.value.length)
  }, [writable])
  const canReact = !group || (!details.failed && details.people.members.some((person) => person.me))
  const title = details.info?.name || chat.name
  const attachment = useAttachment(
    (live || !!demo) && writable && !demo?.full(),
    !online || !page || !!pending || voiceOpen,
  )
  const results = useMemo(
    () =>
      page && own.length
        ? mergeMessages(page.messages, unseenReplies(own, page.messages))
        : page?.messages,
    [page, own],
  )
  const viewerPhotos = useMemo(() => {
    if (!photoId || !results) return undefined
    return photoGroup(results, chat.kind === 'group', divider?.id, photoId).map((m) => ({
      id: m.id,
      caption: m.text !== 'Photo' ? m.text.replace(/^Photo · /, '') : undefined,
    }))
  }, [photoId, results, chat.kind, divider?.id])
  const jump = useQuoteJump(results, page?.next, busy, !online || failure, older, (id) => {
    const index = results?.findIndex((message) => message.id === id) ?? -1
    log.current
      ?.querySelector<HTMLElement>('[data-message-index="' + index + '"]')
      ?.scrollIntoView({ block: 'center' })
  })
  const viewWarning = useViewed(
    log,
    chat,
    page,
    live &&
      online &&
      !busy &&
      !failure &&
      !staleHistory &&
      !jump.loading &&
      !jump.back &&
      !jump.highlight &&
      !attachment.open &&
      !details.open &&
      !picker.open &&
      !voiceOpen &&
      !showArt &&
      !photoId &&
      !sharedFile &&
      !target &&
      !actionTarget &&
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
      .then(async (data) => {
        if (stale) return
        // Freeze the boundary for this visit. Search results own their scroll position.
        const expected = openingCount === 0 ? 0 : (data.arrivals?.count ?? openingCount)
        if (expected) {
          const arrivals = (p: Page) => p.messages.filter((m) => m.from === 'them' && m.newInSift)
          let fresh = arrivals(data)
          const cursors = new Set<string>()
          // Bound automatic work if the gateway has gaps or repeats a cursor.
          while (
            fresh.length < expected &&
            data.next &&
            !cursors.has(data.next) &&
            cursors.size < 9
          ) {
            cursors.add(data.next)
            const earlier = await historyLoader(id, data.next).catch(() => undefined)
            if (stale) return
            if (!earlier) break
            data = {
              ...earlier,
              arrivals: data.arrivals,
              messages: mergeMessages(earlier.messages, data.messages),
            }
            fresh = arrivals(data)
          }
          if (fresh.length) {
            setDivider({ id: fresh[0].id, count: fresh.length, partial: fresh.length < expected })
            jumpToDivider.current = true
          }
        }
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
  }, [id, attempt, historyLoader, reconcile, openingCount])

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
            arrivals: data.arrivals,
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
    if (!props.history && latest && (demo || latest.from === 'me'))
      setPage((p) => {
        if (!p || p.messages.some((m) => m.id === latest.id)) return p
        bottom.current = true
        return { ...p, messages: mergeMessages(p.messages, [latest]) }
      })
  }, [latest, props.history, demo])
  useLayoutEffect(() => {
    const el = log.current
    if (!el || !page || busy) return
    const marker = jumpToDivider.current && el.querySelector<HTMLElement>('.new-divider')
    jumpToDivider.current = false
    if (marker) {
      el.scrollTop += marker.getBoundingClientRect().top - el.getBoundingClientRect().top - 12
    } else if (anchor.current) {
      const { id, top } = anchor.current
      const index = page.messages.findIndex((m) => m.id === id)
      const node = el.querySelector<HTMLElement>('[data-message-index="' + index + '"]')
      if (node) el.scrollTop += node.getBoundingClientRect().top - top
    } else if (bottom.current && search === undefined) el.scrollTop = el.scrollHeight
    anchor.current = undefined
    bottom.current = false
  }, [page, search, pending, busy])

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
      el.querySelectorAll<HTMLElement>('[data-bubble]').forEach((node) => {
        const i = Number(node.dataset.messageIndex)
        if (!messages[i]) return
        const rect = node.getBoundingClientRect()
        if (rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1) {
          if (messages[i].from === 'them') seen.add(messages[i].id)
          if (messages[i].id === latest?.id) atEnd = true
        }
      })
      if (!atEnd || !seen.size) return
      const ids = [...seen]
      seen.clear()
      inbox
        .read(id, ids)
        .then((result) => {
          if (!stopped) onRead?.(result)
        })
        .catch(() => {
          /* Keep the count until a confirmed read. */
        })
    }
    const observer = new MutationObserver(check)
    observer.observe(el, { childList: true, subtree: true })
    el.addEventListener('scroll', check)
    window.addEventListener('resize', check)
    check()
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      stopped = true
      observer.disconnect()
      el.removeEventListener('scroll', check)
      window.removeEventListener('resize', check)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [page, online, id, latest, chat.unread, onRead, search, resend, showArt, live, inbox])

  async function older() {
    if (!page?.next || busy || !online) return

    setBusy(true)
    fail(false)
    try {
      const chunk = await historyLoader(id, page.next)
      const el = log.current
      if (el) {
        const edge = el.getBoundingClientRect().top
        const first = [...el.querySelectorAll<HTMLElement>('[data-bubble]')].find(
          (node) => node.getBoundingClientRect().bottom > edge,
        )
        const item = first && results?.[Number(first.dataset.messageIndex)]
        if (first && item) anchor.current = { id: item.id, top: first.getBoundingClientRect().top }
      }
      setPage((p) => ({
        ...chunk,
        arrivals: p?.arrivals,
        messages: mergeMessages(chunk.messages, p?.messages ?? []),
      }))
    } catch {
      fail(true)
    } finally {
      setBusy(false)
    }
  }
  async function send(text: string, again = false) {
    const { setDraft, setPending, sent } = props
    if (!writable || submitting.current || !text.trim() || !online || !page || (!again && pending))
      return
    submitting.current = true
    const mentions = again ? pending?.mentions : props.mentions
    const request = {
      chatId: id,
      text: text.trim(),
      operationId: crypto.randomUUID(),
      ...(group && mentions?.length ? { mentions } : {}),
    }
    picker.close()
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
        : demo
          ? demo.send(request, quote)
          : api.send(request))
      if (quote)
        message.quote = { id: quote.id, text: quote.text, from: quote.from, sender: quote.sender }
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
    if ((!live && !demo) || !writable || !page || !online || pending || submitting.current) return
    const { setPending, sent } = props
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
    if (demo) {
      demo.send({ chatId: id, operationId, text: item.text }, quote, { file, voice })
      props.setQuote?.()
      return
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
      if (quote)
        result.quote = { id: quote.id, text: quote.text, from: quote.from, sender: quote.sender }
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
  const term = search?.trim() ?? ''
  const matches = useMemo(() => {
    const needle = term.toLowerCase()
    return needle && results
      ? results.filter((m) => !m.deleted && m.text.toLowerCase().includes(needle)).reverse()
      : []
  }, [term, results])
  const index = selectedMatch ? matches.findIndex((m) => m.id === selectedMatch) : 0
  const current = matches[index]?.id
  const loadNext = useEffectEvent(older)
  useEffect(() => {
    if (
      !page ||
      busy ||
      failure ||
      !online ||
      !term ||
      index >= 0 ||
      !page.next ||
      !remaining.current
    )
      return
    remaining.current--
    void loadNext()
  }, [page, busy, failure, online, term, index])
  useLayoutEffect(() => {
    if (current)
      log.current?.querySelector('[data-current-match]')?.scrollIntoView({ block: 'center' })
  }, [current, term, props.initialSearch])
  const noDirection = !matches.length || (matches.length === 1 && index >= 0)
  function moveMatch(step: number) {
    if (matches.length)
      selectMatch(matches[index < 0 ? 0 : (index + step + matches.length) % matches.length].id)
  }
  function changeSearch(value?: string) {
    jump.clear()
    remaining.current = 0
    selectMatch(undefined)
    find(value)
  }
  function toggleSearch() {
    changeSearch(search === undefined ? '' : undefined)
  }
  const messageSearch = useRef<HTMLInputElement>(null)
  useShortcuts({
    'Shift+f'() {
      if (search === undefined) toggleSearch()
      else messageSearch.current?.select()
    },
    '.'() {
      if (!composer.current) return
      if (search !== undefined) toggleSearch()
      composer.current.focus()
    },
    Escape() {
      if (search !== undefined) {
        toggleSearch()
        composer.current?.focus()
      } else if (picker.open) picker.close()
      else if (emoji) pickEmoji(false)
      else if (props.quote) props.setQuote?.()
      else back(true)
    },
  })
  return (
    <section
      className="thread"
      {...(live || demo ? attachment.handlers : {})}
      aria-label={'Chat with ' + chat.name}
      onPointerDownCapture={(event) => {
        if (event.pointerType !== 'mouse' && !(event.target as Element).closest('.row'))
          touch(undefined)
      }}
    >
      <header>
        <Button className="back" aria-label="Back to chats" onClick={() => back()}>
          <ArrowLeft />
        </Button>
        <Avatar chat={chat} />
        {group ? (
          <>
            <h1 className="min-w-0 flex-1">
              <button className="block w-full text-left" onClick={() => details.show(true)}>
                <bdi className="block truncate">{title}</bdi>
                <span className="block truncate text-xs font-normal text-[var(--quiet)]">
                  {details.info ? details.info.members.length + ' participants' : 'Group info'}
                </span>
              </button>
            </h1>
            <Button aria-label="Group info" title="Group info" onClick={() => details.show(true)}>
              <Users size={20} />
            </Button>
          </>
        ) : (
          <h1 className="truncate">
            {chat.name}
            {demo?.typing(id) && (
              <span role="status" className="block text-xs font-normal text-[var(--quiet)]">
                Typing…
              </span>
            )}
          </h1>
        )}
        {live && (
          <Button
            className="ml-auto"
            title={
              receipts
                ? 'Read receipts on · Privacy settings'
                : 'Read receipts off · Privacy settings'
            }
            aria-label="Read receipts"
            aria-haspopup="dialog"
            onClick={() => showExplanation(true)}
          >
            {receipts ? <Eye size={20} className="text-[var(--accent)]" /> : <EyeOff size={20} />}
          </Button>
        )}
        <Button
          className={live ? '' : 'ml-auto'}
          title="Search loaded messages"
          aria-label="Search loaded messages"
          aria-keyshortcuts="Control+Shift+f Meta+Shift+f"
          onClick={toggleSearch}
        >
          {search !== undefined ? <X size={21} /> : <Search size={21} />}
        </Button>
      </header>
      {search !== undefined && (
        <div className="search in-thread">
          <Search size={16} />
          <input
            autoFocus={search === ''}
            ref={messageSearch}
            aria-label="Search this chat"
            placeholder="Search loaded messages"
            value={search}
            onChange={(e) => changeSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                moveMatch(e.shiftKey ? -1 : 1)
              }
            }}
          />
          {term && (
            <small role="status" className="shrink-0">
              {busy && index < 0
                ? 'Finding…'
                : index < 0
                  ? 'Match unavailable'
                  : matches.length
                    ? index + 1 + ' / ' + matches.length
                    : 'No matches'}
            </small>
          )}
          <Button
            disabled={noDirection}
            aria-label="Older match"
            title="Older match (Enter)"
            onClick={() => moveMatch(1)}
          >
            <ChevronUp size={18} />
          </Button>
          <Button
            disabled={noDirection}
            aria-label="Newer match"
            title="Newer match (Shift+Enter)"
            onClick={() => moveMatch(-1)}
          >
            <ChevronDown size={18} />
          </Button>
        </div>
      )}
      {search !== undefined && page?.next && !failure && (
        <button
          className="older search-earlier"
          disabled={!online || busy}
          onClick={async () => {
            selectMatch(current)
            await older()
          }}
        >
          Search earlier messages
        </button>
      )}
      {!online && (
        <p className="notice" role="status">
          Offline · You can still draft a message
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
      {(jump.loading || jump.notice || jump.back) && (
        <div className="jump-bar" role="status">
          {jump.back ? (
            <>
              <button onClick={jump.returnToReply}>
                <Reply size={15} /> Back to reply
              </button>
              <button aria-label="Dismiss navigation" onClick={jump.clear}>
                <X size={15} />
              </button>
            </>
          ) : (
            <>
              {jump.loading ? 'Finding original…' : jump.notice}
              <button onClick={jump.clear}>{jump.loading ? 'Cancel' : 'Dismiss'}</button>
            </>
          )}
        </div>
      )}
      <div
        ref={log}
        className="log"
        onScroll={(e) => {
          if (
            e.currentTarget.scrollTop < 25 &&
            !failure &&
            !jump.loading &&
            !jump.highlight &&
            search === undefined
          )
            void older()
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
              {term
                ? 'No matching messages'
                : !live
                  ? 'No messages yet'
                  : !group && !chat.last
                    ? 'No messages synced. Write the first message below.'
                    : 'No messages available in this history'}
            </p>
          )}
          {results && (
            <ConversationRows
              root={log}
              pinned={[current, jump.highlight, actionTarget?.id, reactingTo, photoId]}
              items={results}
              group={chat.kind === 'group'}
              divider={divider}
            >
              {(message, index) => {
                const date = dayLabel(message.at)
                const previous = results[index - 1]
                const photo =
                  message.type === 'attachment' && message.art && message.id !== failedImage
                    ? images[message.art]
                    : undefined
                const separate = !previous || dayLabel(previous.at) !== date
                const options = messageOptions(message)
                const moreActions =
                  (live || !!demo) && (options.forward || (writable && options.delete))
                const actions =
                  moreActions ||
                  ((live || demo) &&
                    ((canReact && message.canReact) || (writable && message.canQuote)))
                return (
                  <div
                    className={
                      'row ' +
                      message.from +
                      (touchRow === message.id ? ' touched' : '') +
                      (!separate && previous.from === message.from ? ' together' : '')
                    }
                    key={message.id}
                    onContextMenu={(event) => {
                      if (
                        !actions ||
                        window.getSelection()?.toString() ||
                        (event.target as HTMLElement).closest('audio,video,a')
                      )
                        return
                      event.preventDefault()
                      anchorActions(
                        event.currentTarget.querySelector<HTMLElement>(
                          '.row-actions button:last-child',
                        ) ?? event.currentTarget,
                      )
                      showActions(message)
                    }}
                    onPointerDown={(event) => {
                      if (event.pointerType !== 'mouse') touch(message.id)
                    }}
                  >
                    <div
                      data-bubble
                      data-message-index={index}
                      data-spotlight={jump.highlight === message.id || undefined}
                      data-current-match={current === message.id ? true : undefined}
                      className={'bubble ' + (photo ? 'art' : '') + (actions ? ' can-react' : '')}
                    >
                      {message.sender && (
                        <strong className="sender-label">
                          {details.people.byId.get(message.memberId ?? '')?.name || message.sender}
                        </strong>
                      )}
                      {message.quote && (
                        <QuoteBlock
                          quote={message.quote}
                          name={chat.name}
                          jump={
                            message.quote.id || message.replyKey
                              ? () => {
                                  changeSearch()
                                  jump.jump(message)
                                }
                              : undefined
                          }
                        />
                      )}
                      {message.type === 'attachment' ? (
                        demo && message.file ? (
                          <DemoFile
                            file={message.file}
                            src={demo.media(message.id)}
                            voice={message.voice}
                            text={message.text}
                          />
                        ) : message.viewOnce ? (
                          <span className="flex items-center gap-2">
                            <EyeOff size={18} className="shrink-0" aria-hidden />
                            <span>
                              View once message
                              <small className="block">Check WhatsApp on your phone</small>
                            </span>
                          </span>
                        ) : photo ? (
                          <button
                            onClick={() => preview(photo)}
                            aria-label={'Enlarge ' + photo.title}
                          >
                            <img
                              src={photo.src}
                              width={photo.width}
                              height={photo.height}
                              alt={photo.alt}
                              onError={() => setFailedImage(message.id)}
                            />
                          </button>
                        ) : live && message.file ? (
                          <>
                            <button
                              className="shared-file"
                              disabled={!online}
                              onClick={() => openFile(message)}
                            >
                              {message.voice ? <Mic size={18} /> : <Paperclip size={18} />}
                              <span className="min-w-0 truncate">
                                <Highlight
                                  text={message.voice ? 'Voice note' : message.file.name}
                                  term={term}
                                />
                              </span>
                              <small>{Math.ceil(message.file.size / 1024)} KiB</small>
                            </button>
                            {message.text.includes(' · ') &&
                              message.text.slice(message.text.indexOf(' · ') + 3) !==
                                message.file.name && (
                                <span>
                                  <Formatted
                                    text={message.text.slice(message.text.indexOf(' · ') + 3)}
                                    term={term}
                                  />
                                </span>
                              )}
                          </>
                        ) : live && message.sticker && message.canViewPhoto ? (
                          <Sticker chatId={id} messageId={message.id} />
                        ) : live && message.canViewPhoto ? (
                          <>
                            <PhotoButton
                              preview={message.preview}
                              online={online}
                              open={() => openPhoto(message.id)}
                            />
                            {message.text !== 'Photo' && (
                              <span>
                                <Formatted
                                  text={message.text.replace(/^Photo · /, '')}
                                  term={term}
                                />
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="flex items-center gap-2">
                            <FileImage size={18} />
                            <Highlight text={message.text} term={term} />
                            {message.from === 'me' && message.operationId ? '' : ' · Unavailable'}
                          </span>
                        )
                      ) : message.deleted ? (
                        <em className="text-[var(--quiet)]">{message.text}</em>
                      ) : (
                        <MentionText message={message} people={details.people} term={term} />
                      )}
                      <time>
                        {message.edited && <span>Edited</span>}
                        {time(message.at)}
                        {live && message.from === 'me' && <DeliveryMark value={message.delivery} />}
                        {!live && message.from === 'me' && (
                          <CheckCheck
                            size={16}
                            aria-label={demo ? 'Sent in demo' : 'Sent in mock'}
                          />
                        )}
                      </time>
                      {actions && (
                        <span className="row-actions">
                          {canReact && message.canReact && (
                            <button
                              className="react-button"
                              aria-label="React to message"
                              title="React to message"
                              disabled={!online}
                              aria-haspopup="dialog"
                              onClick={(event) => {
                                anchorActions(event.currentTarget)
                                chooseTarget(message.id)
                              }}
                            >
                              <SmilePlus size={18} />
                            </button>
                          )}
                          {writable && message.canQuote && (
                            <button
                              className="react-button"
                              title="Reply to message"
                              aria-label="Reply to message"
                              onClick={() => {
                                props.setQuote?.({
                                  id: message.id,
                                  from: message.from,
                                  sender: message.sender,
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
                          {moreActions && (
                            <button
                              className="react-button"
                              aria-label="More message actions"
                              title="More message actions"
                              aria-haspopup="dialog"
                              disabled={!online}
                              onClick={(event) => {
                                anchorActions(event.currentTarget)
                                touch(undefined)
                                showActions(message)
                              }}
                            >
                              <Ellipsis size={18} />
                            </button>
                          )}
                        </span>
                      )}
                    </div>
                    {(live || demo) &&
                      (message.reaction ||
                        message.myReaction ||
                        !!message.groupReactions?.length) && (
                        <div className="reaction">
                          {group && <GroupReactions message={message} people={details.people} />}
                          {message.reaction && (
                            <span
                              role="img"
                              aria-label={chat.name + ' reacted ' + message.reaction}
                            >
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
              }}
            </ConversationRows>
          )}
          {pending && (
            <div className="row me">
              <div className="bubble">
                {pending.quote && <QuoteBlock quote={pending.quote} name={chat.name} />}
                <Formatted text={pending.text} />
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
                  {pending.state !== 'sending' && (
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
                      <button onClick={() => props.setPending()}>Dismiss</button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      {(live || demo) && props.quote && (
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
      {group && details.open && <GroupPanel chat={chat} state={details} />}
      {demo?.full() ? (
        <div role="status" className="foot justify-center">
          You’ve sent {demoSendLimit} messages. Reset the demo to start again.
        </div>
      ) : !writable ? (
        <div className="foot justify-center" role="status">
          {details.failed ? (
            <button className="underline" onClick={details.reload}>
              Couldn’t check posting permissions. Retry
            </button>
          ) : !online ? (
            'Offline'
          ) : !details.info ? (
            'Checking group permissions…'
          ) : details.info.adminsOnly ? (
            'Only admins can post in this group'
          ) : (
            'Group membership could not be confirmed'
          )}
        </div>
      ) : (
        <div className="composer-area">
          {group && (
            <div className="truncate text-xs text-center pb-2 text-[var(--quiet)]">
              Group message to <bdi className="font-semibold">{title}</bdi>
            </div>
          )}
          {emoji && (
            <div className="emojis" ref={emojiBox}>
              <EmojiPalette
                space={4096 - draft.length + range[1] - range[0]}
                choose={(value) => {
                  const [start, end] = range
                  const next = draft.slice(0, start) + value + draft.slice(end)
                  if (next.length > 4096) return
                  props.setDraft(next)
                  pickEmoji(false)
                  const field = composer.current
                  field?.focus({ preventScroll: true })
                  requestAnimationFrame(() =>
                    field?.setSelectionRange(start + value.length, start + value.length),
                  )
                }}
              />
            </div>
          )}
          {group && (
            <>
              {picker.panel}
              {picker.summary}
            </>
          )}
          <div className="composer">
            {attachment.picker}
            {group && picker.trigger}
            <Button
              aria-label="Emoji"
              aria-expanded={emoji}
              onClick={() => {
                picker.close()
                const field = composer.current
                if (field) setRange([field.selectionStart, field.selectionEnd])
                pickEmoji(!emoji)
              }}
            >
              <Smile size={23} />
            </Button>
            <textarea
              rows={1}
              maxLength={4096}
              aria-label="Message"
              aria-keyshortcuts="Control+. Meta+."
              placeholder={
                group ? 'Message the group…' : live ? 'Reply on WhatsApp…' : 'Write a message…'
              }
              ref={composer}
              value={draft}
              onChange={(e) => {
                props.setDraft(e.target.value)
                if (group) {
                  picker.edit(e.target.selectionStart)
                  pickEmoji(false)
                }
              }}
              onClick={() => picker.close()}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
                if (group && picker.keyDown(e)) return
                if (e.key === 'Enter' && !e.shiftKey && !matchMedia('(pointer: coarse)').matches) {
                  e.preventDefault()
                  void send(draft)
                }
              }}
            />
            {(live || demo) && !draft.trim() ? (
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
                onPointerDown={(event) => {
                  // Keep the active textarea through the Send → microphone button swap.
                  if (document.activeElement === composer.current) event.preventDefault()
                }}
                onClick={() => void send(draft)}
              >
                <ArrowUp size={23} strokeWidth={2.3} />
              </Button>
            )}
          </div>
        </div>
      )}
      {attachment.review(title, !!props.quote, sendAttachment)}
      {voiceOpen && (live || demo) && writable && (
        <VoiceNote
          name={title}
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
        <Modal title="Privacy" onClose={() => showExplanation(false)}>
          <ReadControls />
        </Modal>
      )}
      {actionTarget && (live || demo) && (
        <MessageActions
          forwarded={props.forwarded}
          anchor={actionAnchor}
          message={actionTarget}
          quote={
            writable && actionTarget.canQuote
              ? () => {
                  props.setQuote?.({
                    id: actionTarget.id,
                    from: actionTarget.from,
                    sender: actionTarget.sender,
                    text: quoteExcerpt(actionTarget.text),
                  })
                  showActions(undefined)
                  composer.current?.focus()
                }
              : undefined
          }
          react={
            canReact && actionTarget.canReact
              ? () => {
                  chooseTarget(actionTarget.id)
                  showActions(undefined)
                }
              : undefined
          }
          name={title}
          online={online}
          writable={writable}
          close={() => showActions(undefined)}
          changed={(updated) => {
            const apply = (m: Message) => (m.id === updated.id ? updated : m)
            confirmOwn((current) => current.map(apply))
            setPage((current) => current && { ...current, messages: current.messages.map(apply) })
            if (props.quote?.id === updated.id)
              props.setQuote?.(
                updated.deleted ? undefined : { ...props.quote, text: quoteExcerpt(updated.text) },
              )
            props.changed?.(updated)
          }}
        />
      )}
      {target && (live || demo) && (
        <ReactionPicker
          anchor={actionAnchor}
          message={target}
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
        <PhotoViewer
          chatId={id}
          messageId={photoId}
          photos={viewerPhotos}
          select={openPhoto}
          close={() => openPhoto(undefined)}
        />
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
