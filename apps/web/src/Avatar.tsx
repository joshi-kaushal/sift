import { Demo } from './demo'
import { useContext } from 'react'
import { Coffee, Palette } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { linkRequest } from './linkRequest'
import type { Chat } from '@sift/shared'

const colors = [
  ['#ffcf94', '#ffbd88', '#352133', '#bc4439'],
  ['#b6d6cf', '#c97d4c', '#292738', '#2d504f'],
  ['#efbfc3', '#d88a61', '#522732', '#e76d47'],
  ['#bbcfef', '#ffca98', '#ad5731', '#354566'],
  ['#cfc5e9', '#b8734d', '#2b222a', '#ffc74a'],
  ['#fbd08c', '#975236', '#30252c', '#414d6a'],
  ['#b7d7bc', '#ffd0a9', '#402d37', '#f19a83'],
  ['#b2d3d8', '#e59a6d', '#47303a', '#355557'],
  ['#f4bcb0', '#ffc494', '#733b2d', '#ac4841'],
]
function LinkedAvatar({ chat }: { chat: Chat }) {
  const host = useRef<HTMLSpanElement>(null)
  const [src, image] = useState<string>()
  useEffect(() => {
    const el = host.current
    if (!el || !chat.hasPicture) return
    let stopped = false
    let url = ''
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return
      observer.disconnect()
      void linkRequest('picture', { chatId: chat.id })
        .then((res) => res.blob())
        .then((blob) => {
          if (stopped) return
          url = URL.createObjectURL(blob)
          image(url)
        })
        .catch(() => {
          /* Initials remain visible when a picture expires. */
        })
    })
    observer.observe(el)
    return () => {
      stopped = true
      observer.disconnect()
      if (url) URL.revokeObjectURL(url)
    }
  }, [chat.id, chat.hasPicture])
  return (
    <span ref={host} className="avatar group-icon font-semibold" aria-hidden="true">
      {src ? (
        <img className="size-full object-cover" src={src} alt="" onError={() => image(undefined)} />
      ) : chat.name.startsWith('+') ? (
        chat.name.slice(-2)
      ) : (
        chat.name
          .split(/\s+/)
          .slice(0, 2)
          .map((word) => Array.from(word)[0])
          .join('')
          .toUpperCase()
      )}
    </span>
  )
}
export function Avatar({ chat }: { chat: Chat }) {
  const demo = useContext(Demo)
  if (demo && chat.avatar !== null) return <demo.Portrait i={chat.avatar} className="avatar" />
  if (chat.avatar === null)
    return <LinkedAvatar key={chat.id + String(chat.hasPicture)} chat={chat} />
  if (chat.kind === 'group')
    return <span className="avatar group-icon">{chat.avatar === 9 ? <Coffee /> : <Palette />}</span>
  const i = chat.avatar % colors.length
  const [bg, skin, hair, shirt] = colors[i]
  const long = i % 2 === 0
  return (
    <svg className="avatar" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="32" fill={bg} />
      {long && <path fill={hair} d="M12 49Q17 44 15 30C11 4 47 -2 49 24Q49 44 56 48Q36 61 12 49" />}
      {i === 0 && <circle fill={hair} cx="20" cy="13" r="9" />}
      <path d="M6 68Q10 46 32 47T58 68" fill={shirt} />
      <path fill={skin} d="M26 40H38V49Q32 58 26 49Z" />
      <g transform={i % 3 === 0 ? 'rotate(-6 32 30)' : 'rotate(4 32 30)'}>
        <path fill={hair} d="M16 31Q9 10 27 10Q54 4 48 32Z" />
        <path
          fill={skin}
          d="M18 28Q12 25 15 33Q16 36 20 36C24 50 42 52 46 35Q53 32 49 28Q48 27 46 28V20H18Z"
        />
        <path
          fill={hair}
          d={
            long
              ? 'M16 32Q11 9 30 9Q49 7 48 31Q40 24 36 16Q33 24 16 32'
              : 'M18 31Q8 19 17 16L14 12L22 13Q32 2 39 10Q54 8 46 32L42 22Q28 26 22 20Z'
          }
        />
        {(i === 2 || i === 5) &&
          [16, 23, 30, 38, 45].map((x, j) => (
            <circle key={x} cx={x} cy={19 - Math.sin(j * 0.8) * 5} r={7} fill={hair} />
          ))}
        <g fill="#2a1e28">
          <ellipse cx="26" cy="30" rx="1.45" ry="2" />
          <ellipse cx="39" cy="30" rx="1.45" ry="2" />
        </g>
        <g fill="none" stroke="#42252b" strokeWidth="1.6" strokeLinecap="round">
          <path d="M29 38Q32 41 36 38M24 26L28 25M37 25L41 26" />
          {(i === 1 || i === 6) && (
            <>
              <circle cx="25" cy="31" r="5.5" />
              <circle cx="40" cy="31" r="5.5" />
              <path d="M31 30H34" />
            </>
          )}
        </g>
        {(i === 1 || i === 7) && (
          <path fill={hair} d="M19 32Q24 44 32 43Q42 44 46 32Q44 48 32 48Q20 47 19 32" />
        )}
        {long && (
          <g fill="#ffe78f">
            <circle cx="17" cy="36" r="2" />
            <circle cx="47" cy="36" r="2" />
          </g>
        )}
      </g>
    </svg>
  )
}
