import { useEffect, useEffectEvent, useRef } from 'react'

// One request at a time. The caller removes this sentinel on loading, failure or exhaustion.
export function MoreResults({
  load,
  query = '',
  count,
  online = true,
}: {
  load: () => void
  query?: string
  count: number
  online?: boolean
}) {
  const button = useRef<HTMLButtonElement>(null)
  const advance = useEffectEvent(load)
  useEffect(() => {
    const element = button.current
    if (!element || !online) return
    let timer: number | undefined
    let visible = false
    let done = false
    function schedule() {
      clearTimeout(timer)
      if (done || document.hidden || (!visible && !(query.trim() && count < 12))) return
      timer = window.setTimeout(
        () => {
          if (!element?.isConnected || !element.getClientRects().length || done) return
          done = true
          advance()
        },
        query.trim() ? 180 : 80,
      )
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      schedule()
    })
    observer.observe(element)
    document.addEventListener('visibilitychange', schedule)
    schedule()
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', schedule)
      observer.disconnect()
    }
  }, [query, count, online])
  return (
    <button type="button" disabled={!online} ref={button} className="older" onClick={load}>
      More results
    </button>
  )
}
