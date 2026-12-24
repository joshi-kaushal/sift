import { useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowLeft,
  ArrowRight,
  BatteryFull,
  CheckCheck,
  Coffee,
  Palette,
  Search,
  Signal,
  Wifi,
  Sun,
  Moon,
} from 'lucide-react'
import mark from './sift.svg'

const chats = [
  ['Maya Chen', 'I think we have a winner 🌞', '9:41', 'I finally finished the print ✨'],
  ['Arjun Mehta', 'Dinner tonight?', '9:32', 'Hey, just checking in.', '2'],
  ['Sofia Reyes', 'Sent you the playlist!', '9:18', 'Start with track three.', '1'],
  ['Noah Brooks', 'That works for me', '8:56', 'How about half past six?'],
  ['Isha Patel', 'Let’s catch up this weekend', '8:34', 'How was your week?'],
  ['Eli Parker', 'Photo', '8:02', 'We made it to the beach!'],
  ['Coffee Club', 'Mira: Sunday at ten?', '9:40', 'Jay: Count me in!', '4'],
  ['Print Studio', 'Jay: The proofs are ready', '9:22', 'Mira: I’ll be there soon.'],
]
const groups = 6
const filters = ['All', 'Personal', 'Groups']
const portraits = [
  ['#e9bd91', '#312327', '#d99567', '#992f23'],
  ['#a7babc', '#2a2527', '#a96843', '#37555b'],
  ['#e1ae98', '#52362d', '#f1ba8e', '#537451'],
  ['#bcbcca', '#653932', '#e4a77a', '#364461'],
  ['#bbac9b', '#27201d', '#ad6c4e', '#b56343'],
  ['#98ada0', '#151c28', '#cca079', '#f2d798'],
]
function Portrait({ i }: { i: number }) {
  if (i >= groups) {
    const Icon = [Coffee, Palette][i - groups]
    return (
      <span className="portrait group">
        <Icon size={20} />
      </span>
    )
  }
  const [bg, hair, skin, shirt] = portraits[i]
  return (
    <svg className="portrait" viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" fill={bg} />
      {i % 2 === 0 && <path d="M6 40Q11 28 10 22C8 1 37 0 38 19Q38 30 43 40Z" fill={hair} />}
      {i === 0 && <circle cx="14" cy="10" r="7" fill={hair} />}
      <path d="M4 50Q7 36 20 36H28Q41 36 44 50" fill={shirt} />
      <path d="M20 30H28V38Q24 44 20 38Z" fill={skin} />
      <g transform={'rotate(' + (i % 3 === 0 ? -8 : 6) + ' 24 22)'}>
        <path
          d="M12 19C12 4 36 4 36 20Q41 18 36 26L34 27Q31 35 24 35Q17 35 14 27Q7 18 12 19"
          fill={skin}
        />
        <path
          fill={hair}
          d={
            i % 2 === 0
              ? 'M12 23Q7 6 24 6Q39 6 36 23L29 13Q24 19 12 21'
              : 'M12 21Q6 5 16 9Q20 2 28 6Q39 6 36 22L32 15Q24 18 16 15Z'
          }
        />
        {i === 1 && <path fill={hair} d="M13 23Q16 31 24 30Q32 31 35 23Q34 36 24 36Q14 36 13 23" />}
        <path stroke="#301e20" strokeWidth="1.7" strokeLinecap="round" d="M19 22v1m10-1v1" />
        <path
          stroke="#682d22"
          strokeWidth="1.3"
          strokeLinecap="round"
          fill="none"
          d="M21 28q3 3 6-1"
        />
        {(i === 2 || i === 3) && (
          <g fill="none" stroke="#37272a" strokeWidth="1.25">
            <circle cx="18.5" cy="23" r="4" />
            <circle cx="29.5" cy="23" r="4" />
            <path d="M22.5 22H25" />
          </g>
        )}
      </g>
    </svg>
  )
}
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
                    {i === 3 && <CheckCheck size={14} />}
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
