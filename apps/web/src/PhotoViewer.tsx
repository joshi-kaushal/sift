import { useEffect, useState } from 'react'
import { linkRequest } from './linkRequest'
import { Modal } from './ui'

export function PhotoViewer({
  chatId,
  messageId,
  close,
}: {
  chatId: string
  messageId: string
  close: () => void
}) {
  const [attempt, retry] = useState(0)
  const [src, show] = useState<string>()
  const [failed, fail] = useState(false)
  useEffect(() => {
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
  }, [chatId, messageId, attempt])
  return (
    <Modal title="Photo" onClose={close}>
      {failed ? (
        <>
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
        </>
      ) : src ? (
        <img
          className="mx-auto max-h-[68dvh] rounded-xl object-contain"
          src={src}
          alt="Shared photo"
          onError={() => fail(true)}
        />
      ) : (
        <p role="status">Loading photo…</p>
      )}
    </Modal>
  )
}
