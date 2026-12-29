import { useEffect, useRef, useState } from 'react'
import {
  Apple,
  Flag,
  Heart,
  Lightbulb,
  PawPrint,
  Plane,
  Search,
  Smile,
  Trophy,
  UserRound,
} from 'lucide-react'

interface Entry {
  emoji: string
  annotation: string
  group: number
  tags: string[]
  shortcodes: string[]
  skins?: { emoji: string; tone: number | number[] }[]
}
const categories = [
  [0, 'Smileys', Smile],
  [1, 'People', UserRound],
  [3, 'Animals', PawPrint],
  [4, 'Food', Apple],
  [5, 'Travel', Plane],
  [6, 'Activities', Trophy],
  [7, 'Objects', Lightbulb],
  [8, 'Symbols', Heart],
  [9, 'Flags', Flag],
] as const
let cache: Entry[] | undefined
async function catalog() {
  const data = await import('emoji-picker-element-data/en/emojibase/data.json?raw')
  return (cache ??= JSON.parse(data.default) as Entry[])
}

export function EmojiPalette({
  choose,
  space = 32,
}: {
  choose: (emoji: string) => void
  space?: number
}) {
  const [data, setData] = useState(cache)
  const [error, fail] = useState(false)
  const [query, search] = useState('')
  const [group, change] = useState(0)
  const [tone, setTone] = useState(0)
  const grid = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let active = true
    void catalog()
      .then((rows) => {
        if (active) setData(rows)
      })
      .catch(() => {
        if (active) fail(true)
      })
    return () => {
      active = false
    }
  }, [])
  const term = query.trim().toLowerCase()
  const rows = data?.filter(
    (item) =>
      item.group !== 2 &&
      (term
        ? [item.emoji, item.annotation, ...item.tags, ...item.shortcodes].some((tag) =>
            tag.toLowerCase().includes(term),
          )
        : item.group === group),
  )
  return (
    <div className="emoji-palette" role="group" aria-label="Emoji picker">
      <div className="emoji-tools">
        <label className="search">
          <Search size={16} />
          <input
            type="text"
            aria-label="Search emoji"
            placeholder="Search emoji"
            value={query}
            onChange={(e) => {
              search(e.target.value)
              grid.current?.scrollTo(0, 0)
            }}
          />
        </label>
        <select
          aria-label="Skin tone"
          value={tone}
          onChange={(e) => setTone(Number(e.target.value))}
        >
          {['👋', '👋🏻', '👋🏼', '👋🏽', '👋🏾', '👋🏿'].map((value, i) => (
            <option key={i} value={i}>
              {value}
            </option>
          ))}
          <option value={-1}>All</option>
        </select>
      </div>
      <div className="emoji-categories">
        {categories.map(([id, name, Icon]) => (
          <button
            key={id}
            title={name}
            aria-label={name}
            aria-pressed={!term && group === id}
            onClick={() => {
              change(id)
              search('')
              grid.current?.scrollTo(0, 0)
            }}
          >
            <Icon size={17} />
          </button>
        ))}
      </div>
      <div className="emoji-grid" ref={grid}>
        {rows?.map((item) => {
          const preferred = item.skins?.find((skin) => skin.tone === tone)?.emoji ?? item.emoji
          const values =
            tone === -1 ? [item.emoji, ...(item.skins ?? []).map((s) => s.emoji)] : [preferred]
          return values.map((symbol) => (
            <button
              type="button"
              key={symbol}
              disabled={symbol.length > space}
              title={item.annotation}
              aria-label={item.annotation + ' ' + symbol}
              onClick={() => choose(symbol)}
            >
              {symbol}
            </button>
          ))
        })}
        {!rows?.length && (
          <span role="status">
            {error
              ? 'Emoji unavailable. Reopen to try again.'
              : data
                ? 'No matching emoji'
                : 'Loading emoji…'}
          </span>
        )}
      </div>
      {space < 2 && <small>Message limit reached. Select or remove text first.</small>}
    </div>
  )
}
