import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'

// Measure small groups of variable-height rows. Only visible groups, the overscan
// area and explicit navigation targets need their message DOM and media loaders.
export function HistoryBlock({
  root,
  pinned,
  estimate,
  render,
}: {
  root: RefObject<HTMLDivElement | null>
  pinned: boolean
  estimate: number
  render: () => ReactNode
}) {
  const block = useRef<HTMLDivElement>(null)
  const [spacer, collapse] = useState<number | null>(pinned ? null : estimate)
  const previous = useRef(spacer)
  const atEnd = useRef(false)
  const height = pinned ? null : spacer
  useLayoutEffect(() => {
    const el = block.current,
      log = root.current
    if (!el || !log) return
    const before = previous.current
    previous.current = height
    if (before !== null && height === null && atEnd.current && !pinned) {
      // Shrinking content may already have clamped scrollTop to the new maximum.
      log.scrollTop = log.scrollHeight
      return
    }
    // Restoring an estimated block above the viewport must not move the text in view.
    if (before !== null && height === null) {
      const rect = el.getBoundingClientRect()
      const above = log.getBoundingClientRect().top - rect.top
      if (above > 0) log.scrollTop += (rect.height - before) * Math.min(1, above / before)
    }
  }, [height, root, pinned])
  useLayoutEffect(() => {
    const el = block.current,
      log = root.current
    if (!el || !log) return
    if (pinned || !window.IntersectionObserver) {
      collapse(null)
      return
    }
    let near = true
    const update = () => {
      if (near) {
        atEnd.current = log.scrollHeight - log.clientHeight - log.scrollTop < 2
        collapse(null)
        return
      }
      if (
        el.contains(document.activeElement) ||
        [...el.querySelectorAll<HTMLMediaElement>('audio,video')].some((m) => !m.paused)
      )
        return
      const measured = el.getBoundingClientRect().height
      if (measured > 0) collapse(measured)
    }
    const observer = new IntersectionObserver(
      (entries) => {
        near = entries[entries.length - 1].isIntersecting
        update()
      },
      { root: log, rootMargin: '720px 0px' },
    )
    observer.observe(el)
    el.addEventListener('focusout', update)
    el.addEventListener('pause', update, true)
    return () => {
      observer.disconnect()
      el.removeEventListener('focusout', update)
      el.removeEventListener('pause', update, true)
    }
  }, [root, pinned])
  return (
    <div ref={block} className="history-block" style={height === null ? undefined : { height }}>
      {height === null && render()}
    </div>
  )
}
