import { MoreResults } from './MoreResults'
import { useContext, useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Search, X } from 'lucide-react'
import { chosenContact, contactsPage, type Chat, type Contact } from '@sift/shared'
import { Demo } from './demo'
import { linkRequest } from './linkRequest'
import { Avatar } from './Avatar'
import { Button, Modal } from './ui'

function matches(person: Contact, query: string) {
  const text = query.trim().toLocaleLowerCase()
  if (person.name.toLocaleLowerCase().includes(text)) return true
  const number = text.replace(/[\s()+.-]/g, '')
  return /^\d+$/.test(number) && person.phone?.includes(number)
}

export function NewChat({
  close,
  open,
  online,
}: {
  close: () => void
  open: (chat: Chat) => void
  online: boolean
}) {
  const demo = useContext(Demo)
  const [people, setPeople] = useState<Contact[]>([])
  const [query, search] = useState('')
  const [limit, show] = useState(50)
  const [batch, load] = useState({ offset: 0 })
  const [next, more] = useState<number | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [opening, setOpening] = useState<string>()
  const [failed, fail] = useState(false)
  const selection = useRef<AbortController | null>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const frame = requestAnimationFrame(() => input.current?.focus())
    return () => {
      cancelAnimationFrame(frame)
      selection.current?.abort()
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function read() {
      const offset = batch.offset
      setStatus('loading')
      try {
        const page = demo?.contacts
          ? await demo.contacts(offset)
          : contactsPage.parse(
              await (await linkRequest('contacts?offset=' + offset, undefined, signal)).json(),
            )
        if (signal.aborted) return
        if (page.next !== null && page.next <= offset) throw Error()
        setPeople((current) => {
          const all = new Map(current.map((person) => [person.id, person]))
          for (const person of page.contacts) all.set(person.id, person)
          return [...all.values()].sort((a, b) => a.name.localeCompare(b.name))
        })
        more(page.next)
        setStatus('ready')
      } catch {
        if (!signal.aborted) {
          more(offset)
          setStatus('error')
        }
      }
    }
    if (online) void read()
    return () => controller.abort()
  }, [batch, online, demo])

  async function choose(person: Contact) {
    if (selection.current || !online) return
    const request = new AbortController()
    selection.current = request
    setOpening(person.id)
    fail(false)
    try {
      if (demo?.openContact) {
        const chat = await demo.openContact(person.id)
        if (!request.signal.aborted) open(chat)
        return
      }
      const res = await linkRequest('contact', { id: person.id }, request.signal)
      const { id, preferences } = chosenContact.parse(await res.json())
      if (!request.signal.aborted)
        open({ id, preferences, kind: 'personal', name: person.name, avatar: null, last: null })
    } catch {
      if (request.signal.aborted) return
      selection.current = null
      setOpening(undefined)
      fail(true)
    }
  }
  const results = people.filter((person) => matches(person, query))
  return (
    <Modal title="New chat" onClose={close}>
      <label className="search">
        <Search size={18} />
        <input
          ref={input}
          placeholder="Search by name or phone number"
          aria-label="Search by name or phone number"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => {
            search(e.target.value)
            show(50)
          }}
        />
        {query && (
          <Button
            aria-label="Clear contact search"
            onClick={() => {
              search('')
              show(50)
              input.current?.focus()
            }}
          >
            <X size={16} />
          </Button>
        )}
      </label>
      <div className="flex justify-between mt-5 mb-2 text-xs font-semibold text-[var(--muted)]">
        <span>Saved contacts</span>
        <span aria-live="polite">{results.length || ''}</span>
      </div>
      {!online ? (
        <p role="alert">Reconnect to open a chat.</p>
      ) : (
        failed && <p role="alert">Couldn’t open that chat. Please try again.</p>
      )}
      <div className="contact-list" data-compact={people.length <= 3}>
        {results.slice(0, limit).map((person) => (
          <button
            key={person.id}
            className="chat-row"
            disabled={!online || !!opening}
            onClick={() => void choose(person)}
          >
            <Avatar
              chat={{
                id: person.id,
                name: person.name,
                avatar: null,
                last: null,
                kind: 'personal',
              }}
            />
            <span className="min-w-0 flex-1">
              <strong className="block truncate" dir="auto">
                {person.name}
              </strong>
              <span className="preview">
                {opening === person.id ? 'Opening…' : (person.phone ?? 'Phone number unavailable')}
              </span>
            </span>
            <ArrowUpRight size={17} aria-hidden="true" className="text-[var(--muted)]" />
          </button>
        ))}
        {results.length > limit && (
          <MoreResults key={limit} count={limit} load={() => show(limit + 50)} />
        )}
        {status === 'loading' ? (
          <p className="notice" role="status">
            Loading contacts…
          </p>
        ) : status === 'error' ? (
          <p className="notice" role="alert">
            Couldn’t load contacts.{' '}
            <button onClick={() => load({ offset: next ?? 0 })}>Retry</button>
          </p>
        ) : (
          <>
            {!results.length && next === null && (
              <p className="notice">
                {query ? 'No matching contacts' : 'No saved contacts synced yet'}
              </p>
            )}
            {next !== null && results.length <= limit && !opening && (
              <MoreResults
                key={next}
                count={results.length}
                query={query}
                online={online}
                load={() => load({ offset: next })}
              />
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
