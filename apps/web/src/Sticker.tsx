import { useEffect, useRef, useState } from 'react'
import { Sticker as StickerIcon } from 'lucide-react'
import { linkRequest } from './linkRequest'

export function Sticker({ chatId, messageId }: { chatId: string; messageId: string }) {
  const host = useRef<HTMLSpanElement>(null)
  const [src, show] = useState<string>()
  const [failed, fail] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const node = host.current
    if (!node) return
    const controller = new AbortController()
    let url = ''
    let visible = false
    let started = false
    function load() {
      if (!visible || started || document.hidden || !navigator.onLine || controller.signal.aborted)
        return
      started = true
      observer.disconnect()
      void linkRequest('photo', { chatId, messageId }, controller.signal)
        .then((response) => response.blob())
        .then((blob) => {
          if (controller.signal.aborted) return
          if (blob.type !== 'image/webp' || blob.size > 1024 * 1024) throw Error('Invalid sticker')
          url = URL.createObjectURL(blob)
          show(url)
        })
        .catch(() => {
          if (!controller.signal.aborted) fail(true)
        })
    }
    const observer = new IntersectionObserver((entries) => {
      visible = entries.at(-1)?.isIntersecting ?? false
      load()
    })
    observer.observe(node)
    document.addEventListener('visibilitychange', load)
    window.addEventListener('online', load)
    return () => {
      controller.abort()
      observer.disconnect()
      document.removeEventListener('visibilitychange', load)
      window.removeEventListener('online', load)
      if (url) URL.revokeObjectURL(url)
    }
  }, [chatId, messageId, attempt])

  return (
    <span ref={host} className="sticker">
      {failed ? (
        <button
          className="underline"
          onClick={() => {
            show(undefined)
            fail(false)
            retry((n) => n + 1)
          }}
        >
          Retry sticker
        </button>
      ) : src ? (
        <img src={src} alt="Sticker" width={144} height={144} onError={() => fail(true)} />
      ) : (
        <StickerIcon size={30} aria-label="Sticker" />
      )}
    </span>
  )
}
