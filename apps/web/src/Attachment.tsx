import { Demo } from './demo'
import { useContext, useEffect, useRef, useState, type DragEvent, type ClipboardEvent } from 'react'
import { ArrowUp, FileText, Paperclip, Upload } from 'lucide-react'
import {
  acceptFiles,
  captionLimit,
  fileInfo,
  fileError,
  messageSchema,
  type AttachmentRequest,
} from '@sift/shared'
import { Rejected } from './format'
import { Button, Modal } from './ui'

export function uploadFile(
  input: AttachmentRequest,
  file: File,
  progress: (percent: number) => void,
) {
  const form = new FormData()
  form.set('meta', JSON.stringify(input))
  form.set('file', file, 'upload')
  return new Promise<unknown>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/api/link/attachment')
    xhr.setRequestHeader('X-Sift', 'pairing')
    xhr.timeout = 120000
    xhr.responseType = 'json'
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(Math.floor((e.loaded / e.total) * 100))
    }
    xhr.onerror = xhr.ontimeout = xhr.onabort = () => reject(Error())
    xhr.onload = () => {
      if (xhr.status >= 400 && xhr.status < 500) return reject(new Rejected())
      if (xhr.status !== 200) return reject(Error())
      resolve(xhr.response)
    }
    xhr.send(form)
  }).then((raw) => {
    const result = messageSchema.parse(raw)
    if (
      result.type !== 'attachment' ||
      result.from !== 'me' ||
      result.chatId !== input.chatId ||
      result.operationId !== input.operationId
    )
      throw Error()
    return result
  })
}

function Preview({ file }: { file: File }) {
  const [url, setUrl] = useState('')
  const [failed, fail] = useState(false)
  const info = fileInfo(file.name)!
  useEffect(() => {
    const src = URL.createObjectURL(file)
    setUrl(src)
    return () => URL.revokeObjectURL(src)
  }, [file])
  if (failed) return <p>Preview unavailable. Check the file before sending.</p>
  if (info.kind === 'Document') return <FileText size={46} strokeWidth={1.5} aria-hidden="true" />
  if (!url) return null
  const props = { src: url, onError: () => fail(true) }
  if (info.kind === 'Photo') return <img {...props} alt="Attachment preview" />
  if (info.kind === 'Video')
    return <video {...props} controls playsInline preload="metadata" aria-label="Video preview" />
  return <audio {...props} controls preload="metadata" aria-label="Audio preview" />
}

function Review({
  file,
  name,
  close,
  send,
  disabled,
  quoted,
}: {
  file: File
  name: string
  close: () => void
  send: (file: File, caption: string) => void
  disabled: boolean
  quoted: boolean
}) {
  const demo = useContext(Demo)
  const [caption, write] = useState('')
  const info = fileInfo(file.name)!
  const size =
    file.size < 1048576
      ? Math.ceil(file.size / 1024) + ' KiB'
      : (file.size / 1048576).toFixed(1) + ' MiB'
  return (
    <Modal title={'Send to ' + name} onClose={close}>
      <div className="attachment-review">
        <div className="attachment-preview">
          <Preview file={file} />
        </div>
        <div className="mt-3 font-semibold break-all" dir="auto">
          {file.name}
        </div>
        <div className="text-sm text-[var(--quiet)]">
          {demo && 'This tab only · '}
          {info.method === 'sendFile'
            ? info.kind === 'Document'
              ? 'Document'
              : info.kind + ' as file'
            : info.kind}{' '}
          · {size}
          {quoted ? ' · Quoted reply' : ''}
        </div>
        <textarea
          aria-label="Caption"
          placeholder="Add a caption…"
          rows={2}
          maxLength={captionLimit}
          value={caption}
          onChange={(e) => write(e.target.value)}
        />
        <div className="flex items-center gap-2 justify-end mt-3">
          <button className="px-4 py-2" onClick={close}>
            Cancel
          </button>
          <button
            className="attach-send"
            disabled={disabled}
            onClick={() => send(file, caption.trim())}
          >
            Send <ArrowUp size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    </Modal>
  )
}

export function useAttachment(active: boolean, disabled: boolean) {
  const demo = useContext(Demo)
  const input = useRef<HTMLInputElement>(null)
  const [file, select] = useState<File>()
  const [error, warn] = useState('')
  const [dragging, drag] = useState(false)
  function choose(files: FileList | null) {
    if (!files?.length || !active || disabled || file) return
    const reason =
      files.length === 1
        ? (demo?.checkFile(files[0].size) ?? fileError(files[0]))
        : 'Choose one attachment at a time.'
    if (reason) {
      warn(reason)
      return
    }
    warn('')
    select(files[0])
  }
  const handlers = {
    onDragOver(e: DragEvent) {
      if (!e.dataTransfer.types.includes('Files')) return
      e.preventDefault()
      if (active && !disabled && !file) drag(true)
    },
    onDragLeave(e: DragEvent) {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) drag(false)
    },
    onDrop(e: DragEvent) {
      drag(false)
      if (!e.dataTransfer.files.length) return
      e.preventDefault()
      choose(e.dataTransfer.files)
    },
    onPaste(e: ClipboardEvent) {
      if (!e.clipboardData.files.length) return
      e.preventDefault()
      choose(e.clipboardData.files)
    },
  }
  const picker = active && (
    <>
      <input
        hidden
        type="file"
        ref={input}
        accept={acceptFiles}
        aria-label="Choose attachment"
        onChange={(e) => {
          choose(e.target.files)
          e.target.value = ''
        }}
      />
      <Button
        disabled={disabled}
        title={demo ? 'Attach file · 5 MiB per file · 25 MiB per session' : 'Attach file'}
        aria-label="Attach file"
        onClick={() => input.current?.click()}
      >
        <Paperclip size={21} />
      </Button>
    </>
  )
  function review(name: string, quoted: boolean, send: (file: File, caption: string) => void) {
    if (!active) return null
    if (error)
      return (
        <Modal title="Can’t attach file" onClose={() => warn('')}>
          <p role="alert">{error}</p>
          {demo ? (
            <p>
              Photos, videos, audio and documents stay in this tab. Up to 5 MiB per file and 25 MiB
              total, including voice notes.
            </p>
          ) : (
            <p>
              JPG and PNG up to 8 MiB. MP4, MOV, WebM, MP3, WAV, M4A, OGG, Opus, FLAC, PDF, TXT,
              CSV, DOCX, XLSX and PPTX up to 16 MiB.
            </p>
          )}
          <button className="confirm" onClick={() => warn('')}>
            Got it
          </button>
        </Modal>
      )
    if (file)
      return (
        <Review
          name={name}
          file={file}
          quoted={quoted}
          disabled={disabled}
          close={() => select(undefined)}
          send={(chosen, caption) => {
            select(undefined)
            send(chosen, caption)
          }}
        />
      )
    if (dragging)
      return (
        <div className="drop-file">
          <Upload size={26} /> Drop a file to preview
        </div>
      )
    return null
  }
  return { handlers, picker, review, open: !!file || !!error || dragging }
}
