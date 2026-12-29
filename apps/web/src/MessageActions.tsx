import { MoreResults } from './MoreResults'
import { Demo } from './demo'
import { Copy, Reply, SmilePlus } from 'lucide-react'
import { useContext, useEffect, useRef, useState } from 'react'
import { Forward, Pencil, Trash2, Search } from 'lucide-react'
import {
  actionResult,
  changedMessage,
  editDeadline,
  messageOptions,
  overviewSchema,
  quoteExcerpt,
  type Chat,
  type Message,
  type MessageAction,
} from '@sift/shared'
import { Avatar } from './Avatar'
import { linkRequest } from './linkRequest'
import { Modal } from './ui'

function DestinationPicker({ source, choose }: { source: string; choose: (chat: Chat) => void }) {
  const demo = useContext(Demo)
  const [scope, switchTo] = useState<'Personal' | 'Groups'>('Personal')
  const [query, search] = useState('')
  const [chats, list] = useState<Chat[]>([])
  const [offset, load] = useState(0)
  const [next, more] = useState<number | null>(null)
  const [attempt, retry] = useState(0)
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')
  useEffect(() => {
    const controller = new AbortController()
    setStatus('loading')
    const result = demo
      ? demo
          .chats()
          .then((chats) => ({ chats: chats.filter((c) => !c.preferences?.archived), next: null }))
      : linkRequest(
          'personal?offset=' + offset + '&scope=' + scope,
          undefined,
          controller.signal,
        ).then(async (response) => overviewSchema.parse(await response.json()))
    void result
      .then((page) => {
        if (controller.signal.aborted) return
        if (page.next !== null && page.next <= offset) throw Error()
        list((current) => {
          const rows = new Map((offset ? current : []).map((c) => [c.id, c]))
          for (const chat of page.chats)
            if (chat.id !== source && (chat.kind === 'personal') === (scope === 'Personal'))
              rows.set(chat.id, chat)
          return [...rows.values()]
        })
        more(page.next)
        setStatus('ready')
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus('failed')
      })
    return () => controller.abort()
  }, [offset, scope, attempt, source, demo])
  const shown = chats.filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <>
      <label className="search mt-4">
        <Search size={18} />
        <input
          aria-label="Search recipients"
          placeholder="Search chats"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <div className="filters">
        {(['Personal', 'Groups'] as const).map((value) => (
          <button
            key={value}
            aria-pressed={value === scope}
            onClick={() => {
              if (value === scope) return
              list([])
              load(0)
              switchTo(value)
              more(null)
              search('')
            }}
          >
            {value}
          </button>
        ))}
      </div>
      <div className="forward-list">
        {shown.map((chat) => (
          <button key={chat.id} className="chat-row" onClick={() => choose(chat)}>
            <Avatar chat={chat} />
            <span className="truncate">{chat.name}</span>
          </button>
        ))}
        {status === 'ready' && next !== null && (
          <MoreResults key={next} count={shown.length} query={query} load={() => load(next)} />
        )}
      </div>
      {status === 'loading' ? (
        <p role="status">Loading chats…</p>
      ) : status === 'failed' ? (
        <p role="alert">
          Unable to load chats.{' '}
          <button className="underline" onClick={() => retry((n) => n + 1)}>
            Retry
          </button>
        </p>
      ) : (
        <>{!shown.length && next === null && <p>No matching chats.</p>}</>
      )}
    </>
  )
}

export function MessageActions({
  anchor,
  message,
  name,
  online,
  writable,
  close,
  changed,
  quote,
  react,
}: {
  quote?: () => void
  react?: () => void
  message: Message
  name: string
  online: boolean
  writable: boolean
  close: () => void
  changed: (message: Message) => void
  anchor?: HTMLElement
}) {
  const demo = useContext(Demo)
  const [copyFailed, failed] = useState(false)
  const [mode, setMode] = useState<MessageAction['action'] | 'menu'>('menu')
  const [text, edit] = useState(message.text)
  const [recipient, choose] = useState<Chat>()
  const [state, status] = useState<'ready' | 'working' | 'unknown' | 'rejected' | 'sent'>('ready')
  const busy = useRef(false)
  const options = messageOptions(message)
  const deadline = editDeadline(message)
  const [expired, setExpired] = useState(() => Date.now() >= deadline)
  useEffect(() => {
    if (!options.edit || expired) return
    const timer = window.setTimeout(() => setExpired(true), Math.max(0, deadline - Date.now()))
    return () => window.clearTimeout(timer)
  }, [deadline, expired, options.edit])
  const expiryNotice = 'The 15-minute edit window has closed.'
  const titles = {
    menu: 'Message actions',
    edit: 'Edit message',
    delete: demo ? 'Delete this demo message?' : 'Delete for everyone?',
    forward: recipient ? 'Confirm forward' : 'Forward message',
  }
  async function submit() {
    if (!online || (!demo && !navigator.onLine) || busy.current || mode === 'menu') return
    if (mode === 'edit' && Date.now() >= deadline) {
      setExpired(true)
      return
    }
    const source = {
      chatId: message.chatId,
      messageId: message.id,
      expected: message.text,
      operationId: crypto.randomUUID(),
    }
    let request: MessageAction
    if (mode === 'forward') {
      if (!recipient) return
      request = { ...source, action: mode, destination: recipient.id }
    } else {
      if (!writable) return
      request =
        mode === 'edit'
          ? { ...source, action: mode, text: text.trim() }
          : { ...source, action: mode }
    }
    busy.current = true
    status('working')
    try {
      if (demo) demo.action(request)
      else actionResult.parse(await (await linkRequest('action', request)).json())
      if (mode === 'forward') {
        status('sent')
        return
      }
      changed(changedMessage(message, mode === 'edit' ? text.trim() : undefined))
      close()
    } catch (error) {
      status(typeof error === 'number' && error >= 400 && error < 500 ? 'rejected' : 'unknown')
    }
  }
  const disabled =
    !online ||
    (mode !== 'forward' && !writable) ||
    (mode === 'edit' && (expired || !text.trim() || text.trim() === message.text))
  return (
    <Modal
      title={titles[mode]}
      anchor={mode === 'menu' ? anchor : undefined}
      onClose={() => {
        if (state !== 'working') close()
      }}
    >
      {mode !== 'menu' && (
        <blockquote className="reaction-preview" dir="auto">
          {quoteExcerpt(message.text)}
        </blockquote>
      )}
      {state === 'working' ? (
        <p role="status">Waiting for WhatsApp…</p>
      ) : state === 'unknown' ? (
        <p role="alert">Couldn’t confirm this action. Check WhatsApp before trying again.</p>
      ) : state === 'rejected' ? (
        <p role="alert">
          The action was declined. Refresh the conversation and check the message and your
          permissions.
        </p>
      ) : state === 'sent' ? (
        <p role="status">
          Forwarded to <bdi>{recipient?.name}</bdi>.
        </p>
      ) : mode === 'menu' ? (
        <div className="organize-actions">
          {quote && (
            <button onClick={quote}>
              <Reply />
              Reply
            </button>
          )}
          {react && (
            <button onClick={react}>
              <SmilePlus />
              React
            </button>
          )}
          {message.type === 'text' && (
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(message.text)
                  close()
                } catch {
                  failed(true)
                }
              }}
            >
              <Copy />
              Copy text
            </button>
          )}
          {copyFailed && (
            <small role="alert">Clipboard unavailable. Select the text to copy it.</small>
          )}
          {options.forward && !demo?.full() && (
            <button onClick={() => setMode('forward')}>
              <Forward />
              Forward message
            </button>
          )}
          {writable && options.edit && !expired && (
            <button onClick={() => setMode('edit')}>
              <Pencil />
              Edit message
            </button>
          )}
          {writable && options.delete && (
            <button onClick={() => setMode('delete')}>
              <Trash2 />
              {demo ? 'Delete message' : 'Delete for everyone'}
            </button>
          )}
          {writable && options.edit && expired && (
            <small role="status" className="px-3">
              {expiryNotice}
            </small>
          )}
        </div>
      ) : mode === 'forward' && !recipient ? (
        <DestinationPicker source={message.chatId} choose={choose} />
      ) : (
        <>
          {mode === 'edit' ? (
            <>
              <textarea
                className="edit-message"
                autoFocus
                aria-label="Edited text"
                dir="auto"
                maxLength={4096}
                value={text}
                onChange={(e) => edit(e.target.value)}
              />
              <p role="status">
                {expired
                  ? expiryNotice + ' You can still copy your draft.'
                  : 'You can edit a message for 15 minutes after sending it.'}
              </p>
            </>
          ) : mode === 'delete' ? (
            demo ? (
              <p>
                Remove this message from your demo conversation with <bdi>{name}</bdi>?
              </p>
            ) : (
              <p>
                Ask WhatsApp to remove this message for everyone in <bdi>{name}</bdi>. People may
                already have seen or saved it. This cannot be undone.
              </p>
            )
          ) : (
            recipient && (
              <>
                <div className="flex items-center gap-3 mt-4">
                  <Avatar chat={recipient} />
                  <strong className="break-all" dir="auto">
                    {recipient.name}
                  </strong>
                </div>
                <p>
                  {recipient.kind === 'group'
                    ? 'Forward to everyone in this group?'
                    : 'Forward to this person?'}
                </p>
              </>
            )
          )}
          <div className="flex items-baseline justify-end gap-5">
            <button onClick={() => (recipient ? choose(undefined) : setMode('menu'))}>
              {recipient ? 'Change recipient' : 'Back'}
            </button>
            <button
              className="confirm disabled:opacity-50"
              disabled={disabled}
              onClick={() => void submit()}
            >
              {mode === 'edit'
                ? 'Save edit'
                : mode === 'forward'
                  ? 'Forward'
                  : demo
                    ? 'Delete message'
                    : 'Delete for everyone'}
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}
