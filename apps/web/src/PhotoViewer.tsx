import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Formatted } from './Formatted'
import { linkRequest } from './linkRequest'
import { Modal } from './ui'

export interface ViewerPhoto {
  id: string
  caption?: string
}

function PhotoSlide({
  chatId,
  messageId,
  loadUrl,
}: {
  chatId: string
  messageId: string
  loadUrl?: (id: string) => string | undefined
}) {
  const [attempt, retry] = useState(0)
  const [src, show] = useState<string>()
  const [failed, fail] = useState(false)
  const direct = loadUrl?.(messageId)
  useEffect(() => {
    if (loadUrl) {
      fail(!direct)
      show(direct)
      return
    }
    const controller = new AbortController()
    let url: string | undefined
    void linkRequest('photo', { chatId, messageId }, controller.signal)
      .then((response) => response.blob())
      .then((blob) => {
        if (controller.signal.aborted) return
        if (!['image/jpeg', 'image/png'].includes(blob.type)) throw Error('Unsupported photo')
        url = URL.createObjectURL(blob)
        show(url)
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true)
      })
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [chatId, messageId, attempt, loadUrl, direct])
  if (failed)
    return (
      <div className="photo-status">
        <p role="alert">
          Couldn’t open this photo. It may have expired. Check WhatsApp on your phone.
        </p>
        <button
          className="confirm"
          onClick={() => {
            show(undefined)
            fail(false)
            retry((n) => n + 1)
          }}
        >
          Try again
        </button>
      </div>
    )
  if (!src) return <p role="status">Loading photo…</p>
  return <img className="photo-slide-img" src={src} alt="Shared photo" onError={() => fail(true)} />
}

export function PhotoViewer({
  chatId,
  messageId,
  photos,
  select,
  loadUrl,
  close,
}: {
  chatId: string
  messageId: string
  photos?: ViewerPhoto[]
  select?: (id: string) => void
  loadUrl?: (id: string) => string | undefined
  close: () => void
}) {
  const items: ViewerPhoto[] =
    photos?.length && photos.some((item) => item.id === messageId) ? photos : [{ id: messageId }]
  const index = Math.max(
    0,
    items.findIndex((item) => item.id === messageId),
  )
  const active = items[index]
  const multiple = items.length > 1 && !!select
  const swipe = useRef<{ id: number; x: number; y: number } | null>(null)
  function goTo(target: number) {
    if (!multiple || target === index) return
    select(items[target].id)
  }
  function step(delta: number) {
    if (!multiple) return
    select(items[(index + delta + items.length) % items.length].id)
  }
  return (
    <Modal
      title={multiple ? `Photo ${index + 1} of ${items.length}` : 'Photo'}
      onClose={close}
      onKeyDown={(event) => {
        if (!multiple || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey)
          return
        if (event.target instanceof Element && event.target.closest('input, textarea, select'))
          return
        if (event.key === 'ArrowLeft') {
          event.preventDefault()
          step(-1)
        } else if (event.key === 'ArrowRight') {
          event.preventDefault()
          step(1)
        } else if (event.key === 'Home') {
          event.preventDefault()
          goTo(0)
        } else if (event.key === 'End') {
          event.preventDefault()
          goTo(items.length - 1)
        }
      }}
    >
      <div
        className="photo-stage"
        onPointerDown={(event) => {
          if (!multiple || event.pointerType === 'mouse') return
          swipe.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
        }}
        onPointerUp={(event) => {
          const start = swipe.current
          if (!start || start.id !== event.pointerId) return
          swipe.current = null
          const dx = event.clientX - start.x
          const dy = event.clientY - start.y
          if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.3) step(dx < 0 ? 1 : -1)
        }}
        onPointerCancel={() => {
          swipe.current = null
        }}
      >
        {multiple && (
          <button
            type="button"
            className="photo-nav prev"
            aria-label="Previous photo"
            onClick={() => step(-1)}
          >
            <ChevronLeft size={22} aria-hidden="true" />
          </button>
        )}
        <div className="photo-frame">
          <PhotoSlide key={active.id} chatId={chatId} messageId={active.id} loadUrl={loadUrl} />
        </div>
        {multiple && (
          <button
            type="button"
            className="photo-nav next"
            aria-label="Next photo"
            onClick={() => step(1)}
          >
            <ChevronRight size={22} aria-hidden="true" />
          </button>
        )}
      </div>
      {active.caption && (
        <p className="photo-caption">
          <Formatted text={active.caption} />
        </p>
      )}
      {multiple && (
        <div className="photo-dots" role="group" aria-label="Photos in this group">
          {items.map((item, i) => (
            <button
              key={item.id}
              type="button"
              aria-label={`Photo ${i + 1} of ${items.length}`}
              aria-current={i === index ? 'true' : undefined}
              onClick={() => goTo(i)}
            />
          ))}
        </div>
      )}
    </Modal>
  )
}
