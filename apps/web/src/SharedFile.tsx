import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { fileInfo, type Message } from '@sift/shared'
import { Modal } from './ui'
import { linkRequest } from './linkRequest'

export function SharedFile({
  chatId,
  messageId,
  file,
  close,
}: {
  chatId: string
  messageId: string
  file: NonNullable<Extract<Message, { type: 'attachment' }>['file']>
  close: () => void
}) {
  const [url, show] = useState('')
  const [failed, fail] = useState(false)
  const [unplayable, unsupported] = useState(false)
  const [attempt, retry] = useState(0)
  const kind = fileInfo(file.name)?.kind
  useEffect(() => {
    const request = new AbortController()
    let src = ''
    void linkRequest('file', { chatId, messageId }, request.signal)
      .then((response) => response.blob())
      .then((blob) => {
        if (request.signal.aborted) return
        if (
          blob.type.split(';')[0] !== file.mime ||
          blob.size !== file.size ||
          fileInfo(file.name)?.mime !== file.mime
        )
          throw Error()
        src = URL.createObjectURL(blob)
        show(src)
      })
      .catch(() => {
        if (!request.signal.aborted) fail(true)
      })
    return () => {
      request.abort()
      if (src) URL.revokeObjectURL(src)
    }
  }, [attempt, chatId, messageId, file])
  return (
    <Modal title={kind ?? 'Attachment'} onClose={close}>
      <div className="attachment-review">
        <strong className="block break-all mb-3" dir="auto">
          {file.name}
        </strong>
        {failed ? (
          <p role="alert">
            Couldn’t open this file. It may have expired.{' '}
            <button
              className="underline"
              onClick={() => {
                fail(false)
                retry(attempt + 1)
              }}
            >
              Try again
            </button>
          </p>
        ) : !url ? (
          <p role="status">Loading file…</p>
        ) : (
          <>
            {unplayable ? (
              <p>This browser can’t play the file.</p>
            ) : kind === 'Video' ? (
              <div className="attachment-preview">
                <video src={url} controls playsInline onError={() => unsupported(true)} />
              </div>
            ) : kind === 'Audio' ? (
              <audio className="w-full" src={url} controls onError={() => unsupported(true)} />
            ) : null}
            <a className="attach-send" href={url} download={file.name}>
              <Download size={18} /> Download
            </a>
          </>
        )}
      </div>
    </Modal>
  )
}
