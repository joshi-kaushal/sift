import { useContext, useEffect, useRef, useState } from 'react'
import { Check, Search, X } from 'lucide-react'
import {
  actionResult,
  overviewSchema,
  quoteExcerpt,
  type Chat,
  type Message,
  type MessageAction,
} from '@sift/shared'
import { MoreResults } from './MoreResults'
import { Demo } from './demo'
import { Avatar } from './Avatar'
import { linkRequest } from './linkRequest'
import { Modal } from './ui'
function DestinationPicker({
  source,
  choose,
  selected,
}: {
  source: string
  choose: (chat: Chat) => void
  selected: Chat[]
}) {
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
          <button
            key={chat.id}
            className="chat-row"
            aria-pressed={selected.some((c) => c.id === chat.id)}
            disabled={selected.length >= 5 && !selected.some((c) => c.id === chat.id)}
            onClick={() => choose(chat)}
          >
            <Avatar chat={chat} />
            <span className="truncate">{chat.name}</span>
            {selected.some((c) => c.id === chat.id) && <Check size={17} aria-hidden />}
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

type Outcome = 'Sent' | 'Declined' | 'Unconfirmed' | 'Not sent'
export function ForwardMessage({
  message,
  online,
  close,
  forwarded,
}: {
  message: Message
  online: boolean
  close: () => void
  forwarded: (chat: Chat) => void
}) {
  const demo = useContext(Demo)
  const [chosen, select] = useState<Chat[]>([])
  const [review, confirm] = useState(false)
  const [allowed, allowGroups] = useState(false)
  const [outcomes, show] = useState<Outcome[]>()
  const busy = useRef(false)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const hasGroup = chosen.some((c) => c.kind === 'group')
  const valid = online && !!chosen.length && chosen.length <= 5 && (!hasGroup || allowed)
  function toggle(chat: Chat) {
    allowGroups(false)
    select((rows) =>
      rows.some((c) => c.id === chat.id)
        ? rows.filter((c) => c.id !== chat.id)
        : rows.length < 5
          ? [...rows, chat]
          : rows,
    )
  }
  async function send() {
    if (!valid || !review || busy.current || outcomes) return
    busy.current = true
    const results: Outcome[] = []
    show([])
    for (const chat of chosen) {
      if (!mounted.current) return
      if (!demo && !navigator.onLine) {
        results.push('Not sent')
        continue
      }
      const request: MessageAction = {
        action: 'forward',
        chatId: message.chatId,
        messageId: message.id,
        expected: message.text,
        operationId: crypto.randomUUID(),
        destination: chat.id,
      }
      try {
        if (demo) demo.action(request)
        else actionResult.parse(await (await linkRequest('action', request)).json())
        results.push('Sent')
      } catch (error) {
        results.push(
          typeof error === 'number' && error >= 400 && error < 500 ? 'Declined' : 'Unconfirmed',
        )
      }
      if (!mounted.current) return
      show([...results])
    }
    busy.current = false
    if (results.every((result) => result === 'Sent')) {
      close()
      if (chosen.length === 1) forwarded(chosen[0])
    } else show(results)
  }
  const complete = outcomes?.length === chosen.length
  return (
    <Modal
      title={outcomes ? 'Forwarding results' : review ? 'Confirm forward' : 'Forward message'}
      onClose={() => {
        if (!busy.current) close()
      }}
    >
      <blockquote className="reaction-preview" dir="auto">
        {quoteExcerpt(message.text)}
      </blockquote>
      {review ? (
        <>
          <ul className="forward-review">
            {chosen.map((chat, i) => (
              <li key={chat.id}>
                <Avatar chat={chat} />
                <div className="min-w-0 flex-1">
                  <bdi className="block break-words">{chat.name}</bdi>
                  <small>{chat.kind === 'group' ? 'Group' : 'Personal'}</small>
                </div>
                {outcomes && (
                  <strong>{outcomes[i] ?? (i === outcomes.length ? 'Sending…' : 'Waiting')}</strong>
                )}
              </li>
            ))}
          </ul>
          {outcomes ? (
            <p role="status">
              {!complete
                ? 'Waiting for WhatsApp…'
                : outcomes.includes('Unconfirmed')
                  ? 'Check WhatsApp before repeating an unconfirmed forward.'
                  : 'Some messages were not sent.'}
            </p>
          ) : (
            <>
              {hasGroup && (
                <label className="group-confirm">
                  <input
                    type="checkbox"
                    checked={allowed}
                    onChange={(e) => allowGroups(e.target.checked)}
                  />
                  Send to everyone in the selected groups
                </label>
              )}
              <div className="forward-footer">
                <button
                  onClick={() => {
                    allowGroups(false)
                    confirm(false)
                  }}
                >
                  Change recipients
                </button>
                <button className="confirm" disabled={!valid} onClick={() => void send()}>
                  Forward
                </button>
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <DestinationPicker source={message.chatId} choose={toggle} selected={chosen} />
          <div className="forward-chosen">
            {chosen.map((chat) => (
              <button key={chat.id} onClick={() => toggle(chat)} aria-label={'Remove ' + chat.name}>
                <bdi className="truncate">{chat.name}</bdi>
                <X size={14} />
              </button>
            ))}
          </div>
          <div className="forward-footer">
            <span role="status">{chosen.length} of 5 selected</span>
            <button
              className="confirm"
              disabled={!chosen.length || !online}
              onClick={() => confirm(true)}
            >
              Review
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}
