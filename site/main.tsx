import { Portrait } from './Portrait'
import { useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, ArrowRight, BatteryFull, Search, Signal, Wifi, Sun, Moon } from 'lucide-react'
import mark from './sift.svg'

import { scenes } from './cast'
const chats = scenes.map(({ name, lines, minutes, unread, group }) => {
  const at = 9 * 60 + 41 - minutes
  const line = (i: number) => (group ? group[i % group.length] + ': ' : '') + lines[i]
  return [
    name,
    line(lines.length - 1),
    Math.floor(at / 60) + ':' + String(at % 60).padStart(2, '0'),
    line(lines.length - 2),
    unread?.toString(),
  ] as const
})
const groups = scenes.findIndex((scene) => scene.group)
const filters = ['All', 'Personal', 'Groups']
function Inbox() {
  const [filter, choose] = useState(1)
  const [light, toggle] = useState(false)
  const [open, select] = useState(-1)
  const [query, search] = useState('')
  const [read, seen] = useState<number[]>([])
  const focus = useRef<HTMLButtonElement>(null)
  const count = (i: number) => (read.includes(i) ? undefined : chats[i][4])
  const filtered = chats
    .map((_, i) => i)
    .filter(
      (i) =>
        (!filter || (filter === 2) === i >= groups) &&
        chats[i][0].toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => chats[b][2].localeCompare(chats[a][2], 'en', { numeric: true }))
  const tabCount = (f: number) =>
    chats.filter((_, i) => count(i) && (f === 2) === i >= groups).length
  const chat = chats[open]
  function show(i: number) {
    select(i)
    if (i >= 0) seen((list) => (list.includes(i) ? list : [...list, i]))
    window.requestAnimationFrame(() => focus.current?.focus({ preventScroll: true }))
  }
  return (
    <div
      className={'phone' + (light ? ' light' : '')}
      role="group"
      aria-label="Fictional Sift demo"
    >
      <div className="system-bar" aria-hidden="true">
        9:41
        <span />
        <Signal size={13} fill="currentColor" />
        <Wifi size={14} />
        <BatteryFull size={17} />
      </div>
      {!chat ? (
        <>
          <div className="app-bar">
            <img src={mark} width="25" alt="" />
            Sift
            <button
              aria-label={light ? 'Use dark theme' : 'Use light theme'}
              onClick={() => toggle(!light)}
            >
              {light ? <Moon /> : <Sun />}
            </button>
          </div>
          <label className="search">
            <Search size={16} />
            <input
              type="search"
              placeholder="Search chats"
              aria-label="Search fictional chats"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <div className="filters">
            {filters.map((name, i) => (
              <button
                key={name}
                aria-pressed={i === filter}
                onClick={() => {
                  choose(i)
                  search('')
                }}
              >
                {name}
                {i > 0 && tabCount(i) > 0 && <small>{tabCount(i)}</small>}
              </button>
            ))}
          </div>
          <div className="rows" key={filter}>
            {filtered.map((i, j) => (
              <button
                key={i}
                ref={j === 0 ? focus : null}
                onClick={() => show(i)}
                className="person"
              >
                <Portrait i={i} />
                <span className="lines">
                  <span>
                    <b>{chats[i][0]}</b>
                    <time>{chats[i][2]}</time>
                  </span>
                  <span>
                    <span>{chats[i][1]}</span>
                    {count(i) && <small>{count(i)} new</small>}
                  </span>
                </span>
              </button>
            ))}
            {!filtered.length && <p>No matching chats</p>}
          </div>
        </>
      ) : (
        <>
          <div className="thread-bar">
            <button ref={focus} onClick={() => show(-1)} aria-label="Back to chats">
              <ArrowLeft size={20} />
            </button>
            <Portrait i={open} />
            <b>{chat[0]}</b>
          </div>
          <div className="thread">
            <small>Fictional conversation</small>
            <p>{chat[3]}</p>
            <p>{chat[1]}</p>
          </div>
          <a href="/demo/" className="reply">
            Open full demo <ArrowRight size={17} />
          </a>
        </>
      )}
      <div className="home-line" />
    </div>
  )
}
createRoot(document.getElementById('preview')!).render(<Inbox />)
const copy = document.querySelector<HTMLButtonElement>('#copy')!
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText('npm ci\nnpm run dev')
    copy.textContent = 'Copied'
  } catch {
    copy.textContent = 'Select to copy'
    const range = document.createRange()
    range.selectNodeContents(document.querySelector('.terminal code')!)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
  }
  setTimeout(() => (copy.textContent = 'Copy'), 2000)
}
function openHash() {
  const to = document.getElementById(location.hash.slice(1))
  if (to instanceof HTMLDetailsElement) to.open = true
}
window.addEventListener('hashchange', openHash)
document.querySelectorAll('a[href^="#"]').forEach((a) =>
  a.addEventListener('click', () => {
    if (a.getAttribute('href') === location.hash) openHash()
  }),
)
openHash()
