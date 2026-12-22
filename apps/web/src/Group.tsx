import { useEffect, useMemo, useState, type KeyboardEvent, type RefObject } from 'react'
import { AtSign, RefreshCw, Search, Users } from 'lucide-react'
import { Highlight } from './MessageSearch'
import {
  groupInfoSchema,
  mentionLimit,
  mentionToken,
  type Chat,
  type GroupInfo,
  type GroupMember,
  type Message,
} from '@sift/shared'
import { Avatar } from './Avatar'
import { Button, Modal } from './ui'
import { linkRequest } from './linkRequest'
import './group.css'

type Member = GroupMember & { label: string; number?: string }
type Directory = { members: Member[]; byId: Map<string, Member> }

function directory(info?: GroupInfo, messages?: Message[]): Directory {
  const names = new Map<string, string>()
  for (const message of messages ?? []) {
    if (message.memberId && message.sender) names.set(message.memberId, message.sender)
  }
  const byId = new Map<string, Member>()
  const members = (info?.members ?? []).map((member) => {
    const digits = member.id.split('@')[0]
    const number = member.id.endsWith('@c.us') ? '+' + digits : undefined
    const label = member.me
      ? 'You'
      : member.name ||
        names.get(member.id) ||
        names.get(member.lid ?? '') ||
        number ||
        'Member · ' + digits.slice(-4)
    const item = { ...member, label, number }
    byId.set(member.id, item)
    if (member.lid) byId.set(member.lid, item)
    return item
  })
  return {
    byId,
    members: members.sort((a, b) => Number(b.me) - Number(a.me) || a.label.localeCompare(b.label)),
  }
}

export function useGroup(
  chatId: string,
  active: boolean,
  revision: number | undefined,
  messages?: Message[],
) {
  const [info, setInfo] = useState<GroupInfo>()
  const [failed, fail] = useState(false)
  const [attempt, retry] = useState(0)
  const [open, show] = useState(false)
  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    fail(false)
    void linkRequest('group', { chatId }, controller.signal)
      .then(async (res) => groupInfoSchema.parse(await res.json()))
      .then((data) => {
        if (data.id !== chatId) throw Error()
        if (!controller.signal.aborted) setInfo(data)
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true)
      })
    return () => controller.abort()
  }, [active, chatId, revision, attempt])
  const people = useMemo(() => directory(info, messages), [info, messages])
  return { info, people, failed, open, show, reload: () => retry((n) => n + 1) }
}
type GroupState = ReturnType<typeof useGroup>

function matches(member: Member, query: string) {
  const term = query.trim().toLowerCase()
  return (
    member.label.toLowerCase().includes(term) ||
    !!member.number?.includes(term.replace(/[ ()-]/g, ''))
  )
}
function MemberRow({ member }: { member: Member }) {
  return (
    <>
      <span className="member-symbol" aria-hidden="true">
        {member.label.startsWith('+') ? (
          <Users size={16} />
        ) : (
          Array.from(member.label)[0]?.toUpperCase()
        )}
      </span>
      <span className="min-w-0 flex-1">
        <bdi className="block truncate font-medium">{member.label}</bdi>
        {member.number && member.label !== member.number && (
          <small className="text-[var(--quiet)]">{member.number}</small>
        )}
      </span>
      {member.role !== 'Member' && <span className="member-role">{member.role}</span>}
    </>
  )
}
export function GroupPanel({ chat, state }: { chat: Chat; state: GroupState }) {
  const [query, search] = useState('')
  const { info, people, failed } = state
  const shown = people.members.filter((p) => matches(p, query))
  return (
    <Modal title="Group info" onClose={() => state.show(false)}>
      <div className="group-info">
        <div className="flex items-center gap-3">
          <Avatar chat={chat} />
          <div className="min-w-0 flex-1">
            <h3 dir="auto" className="break-words">
              {info?.name || chat.name}
            </h3>
            {info && (
              <small className="text-[var(--quiet)]">
                {info.adminsOnly ? 'Only admins can post' : 'Members can post'}
              </small>
            )}
          </div>
          <Button aria-label="Refresh group info" title="Refresh group info" onClick={state.reload}>
            <RefreshCw size={17} />
          </Button>
        </div>
        {failed && (
          <p role="alert">
            {info ? 'Group info may be out of date.' : 'Couldn’t load group info.'}{' '}
            <button className="underline" onClick={state.reload}>
              Try again
            </button>
          </p>
        )}
        {!info && !failed && <p role="status">Loading participants…</p>}
        {info && (
          <>
            {info.description && (
              <p dir="auto" className="whitespace-pre-wrap break-words max-h-28 overflow-auto">
                {info.description}
              </p>
            )}
            <h3 className="mt-5 mb-2">
              {people.members.length} {people.members.length === 1 ? 'participant' : 'participants'}
            </h3>
            <label className="search">
              <Search size={17} />
              <input
                value={query}
                onChange={(e) => search(e.target.value)}
                aria-label="Search participants"
                placeholder="Search participants"
                autoComplete="off"
              />
            </label>
            <ul className="member-list">
              {shown.map((member) => (
                <li className="member-row" key={member.id}>
                  <MemberRow member={member} />
                </li>
              ))}
            </ul>
            {!shown.length && <p>No matching participants</p>}
          </>
        )}
      </div>
    </Modal>
  )
}

export function useMentionPicker(
  people: Directory,
  draft: string,
  mentions: string[] | undefined,
  setDraft: (text: string, id?: string) => void,
  composer: RefObject<HTMLTextAreaElement | null>,
) {
  const [caret, move] = useState<number>()
  const [index, highlight] = useState(0)
  const match = caret === undefined ? undefined : /(?:^|\s)@([^\s@]*)$/u.exec(draft.slice(0, caret))
  const query = match?.[1]
  const choices =
    query === undefined ? [] : people.members.filter((p) => !p.me && matches(p, query)).slice(0, 8)
  const active = Math.min(index, choices.length - 1)
  const selected = mentions ?? []
  const full = selected.length >= mentionLimit
  function close() {
    move(undefined)
  }
  function choose(member: Member) {
    if (caret === undefined || query === undefined || full) return
    const before = draft.slice(0, caret - query.length - 1) + mentionToken(member.id) + ' '
    const text = before + draft.slice(caret)
    if (text.length > 4096) return
    setDraft(text, member.id)
    close()
    requestAnimationFrame(() => {
      composer.current?.focus()
      composer.current?.setSelectionRange(before.length, before.length)
    })
  }
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!match || event.nativeEvent.isComposing) return false
    if (event.key === 'Escape') close()
    else if (!choices.length || full) return false
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const next = (active + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length
      highlight(next)
      document.getElementById('mention-' + next)?.scrollIntoView({ block: 'nearest' })
    } else if (event.key === 'Enter' && !event.shiftKey) choose(choices[active])
    else return false
    event.preventDefault()
    return true
  }
  function edit(position: number) {
    move(position)
    highlight(0)
  }
  const trigger = (
    <Button
      title="Mention someone"
      aria-label="Mention someone"
      aria-expanded={!!match}
      disabled={draft.length > 4094 || full}
      onClick={() => {
        if (match) {
          close()
          return
        }
        const text = draft + (draft && !/\s$/.test(draft) ? ' @' : '@')
        setDraft(text)
        edit(text.length)
        composer.current?.focus()
      }}
    >
      <AtSign size={21} />
    </Button>
  )
  const panel = match && (
    <div className="member-picker" role="group" aria-label="Mention a participant">
      {full || !choices.length ? (
        <div className="p-3 text-sm">
          {full ? 'Mention limit reached' : 'No matching participants'}
        </div>
      ) : (
        choices.map((member, i) => (
          <button
            type="button"
            id={'mention-' + i}
            key={member.id}
            onMouseDown={(e) => e.preventDefault()}
            className={'member-row ' + (i === active ? 'chosen' : '')}
            onClick={() => choose(member)}
          >
            <MemberRow member={member} />
          </button>
        ))
      )}
    </div>
  )
  const summary = selected.length > 0 && (
    <div className="mention-summary">
      {selected.map((id) => (
        <span key={id}>@{people.byId.get(id)?.label ?? 'Unavailable member'}</span>
      ))}
    </div>
  )
  return { trigger, panel, summary, edit, keyDown, close, open: !!match }
}

export function MentionText({
  message,
  people,
  term = '',
}: {
  message: Message
  people: Directory
  term?: string
}) {
  if (!message.mentions?.length)
    return term ? <Highlight text={message.text} term={term} /> : message.text
  const names = new Map<string, string>()
  for (const id of message.mentions) {
    const member = people.byId.get(id)
    if (!member) continue
    names.set(mentionToken(member.id), member.label)
    if (member.lid) names.set(mentionToken(member.lid), member.label)
  }
  return message.text.split(/(@\d+\b)/g).map((part, i) =>
    names.has(part) ? (
      <strong key={i} className="mention-name">
        @{names.get(part)}
      </strong>
    ) : term ? (
      <Highlight key={i} text={part} term={term} />
    ) : (
      part
    ),
  )
}

export function GroupReactions({ message, people }: { message: Message; people: Directory }) {
  const groups = new Map<string, string[]>()
  for (const { actor, emoji } of message.groupReactions ?? []) {
    const labels = groups.get(emoji) ?? []
    labels.push(people.byId.get(actor)?.label ?? 'Group member')
    groups.set(emoji, labels)
  }
  return [...groups].map(([emoji, names]) => (
    <span
      key={emoji}
      role="img"
      title={names.join(', ')}
      aria-label={names.join(', ') + ' reacted ' + emoji}
    >
      {emoji}
      {names.length > 1 && <small> {names.length}</small>}
    </span>
  ))
}
