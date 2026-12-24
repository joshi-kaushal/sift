import { useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowLeft,
  ArrowRight,
  BatteryFull,
  CheckCheck,
  Coffee,
  Mountain,
  Music2,
  Search,
  Signal,
  Wifi,
  X,
  Sun,
  Moon,
  ArrowUp,
} from 'lucide-react'
import mark from './sift.svg'

const chats = [
  ['Maya Chen', 'Coffee at 4? ☕', '9:41', 'Let’s meet at our usual spot.', 'See you there!', '2'],
  [
    'Sam Rivera',
    'Sent you the trail map',
    '9:32',
    'It starts right by the station.',
    'Got it, thanks!',
    '1',
  ],
  ['Mom', 'See you on Sunday ❤️', '9:18', 'I’ll make your favorite.', 'Can’t wait!'],
  ['Theo Bell', 'That sounds perfect!', '8:56', 'I’ll book a table for four.', 'Thank you!'],
  ['Nora Ali', 'Love this one 🎶', '8:34', 'Adding it to the playlist.', 'I knew you would!'],
  ['Eli Brooks', 'On my way', '8:02', 'Just got off the bus.', 'See you soon!'],
  ['Trail crew', 'Sam: Sunday at sunrise?', '9:36', 'Maya: I’m in!', 'Count me in!', '8'],
  [
    'Coffee club',
    'Nora: A new café opened',
    '9:22',
    'Sam: Meet there on Friday?',
    'Friday works!',
    '3',
  ],
  ['On repeat', 'Theo: The playlist is ready', '8:45', 'Maya: Perfect for the train.', 'Love it!'],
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
    const Icon = [Mountain, Coffee, Music2][i - groups]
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
function Inbox({ onChange }: { onChange?: (i: number) => void }) {
  const [filter, choose] = useState(1)
  const [light, toggle] = useState(false)
  const [open, select] = useState(-1)
  const [query, search] = useState('')
  const [sent, reply] = useState<number[]>([])
  const [read, seen] = useState<number[]>([])
  const focus = useRef<HTMLButtonElement>(null)
  const count = (i: number) => (read.includes(i) ? undefined : chats[i][5])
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
    onChange?.(i)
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
                  onChange?.(i === 2 ? -2 : -1)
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
                    {(i === 3 || i === 5 || sent.includes(i)) && <CheckCheck size={14} />}
                    <span>{sent.includes(i) ? chats[i][4] : chats[i][1]}</span>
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
            {sent.includes(open) && (
              <p className="mine">
                {chat[4]} <CheckCheck size={14} />
              </p>
            )}
          </div>
          {sent.includes(open) ? (
            <button className="reply" onClick={() => show(-1)}>
              Back to chats <ArrowLeft size={16} />
            </button>
          ) : (
            <button
              className="reply"
              aria-label={'Try reply: ' + chat[4]}
              onClick={() => reply([...sent, open])}
            >
              {chat[4]} <ArrowUp size={22} />
            </button>
          )}
        </>
      )}
      <div className="home-line" />
    </div>
  )
}
function Tour() {
  const [active, step] = useState(-1)
  return (
    <>
      <div className="guide">
        <div className="kicker">Interactive demo</div>
        <h2>
          {active >= 0 ? 'Try a reply.' : active === -2 ? 'Groups can wait.' : 'Personal first.'}
        </h2>
        <p>
          {active >= 0
            ? 'Tap the suggested reply at the bottom of the chat. It stays inside this demo.'
            : active === -2
              ? 'Choose Personal to return to friends and family, or open a group to catch up.'
              : 'Open a chat or switch to Groups. Everything here is fictional. You don’t need a WhatsApp account.'}
        </p>
        <button className="pill dark" onClick={() => document.querySelector('dialog')?.close()}>
          Done <ArrowRight size={16} />
        </button>
      </div>
      <Inbox onChange={step} />
    </>
  )
}
createRoot(document.getElementById('preview')!).render(<Inbox />)
const demo = document.createElement('dialog')
demo.setAttribute('aria-label', 'Try Sift')
document.body.append(demo)
const root = createRoot(demo)
document.querySelector('#tour')!.addEventListener('click', () => {
  root.render(
    <>
      <button className="close" aria-label="Close demo" onClick={() => demo.close()}>
        <X />
      </button>
      <div className="tour-content">
        <Tour />
      </div>
    </>,
  )
  demo.showModal()
})
demo.addEventListener('click', (e) => {
  if (e.target === demo) demo.close()
})
demo.addEventListener('close', () => root.render(null))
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
