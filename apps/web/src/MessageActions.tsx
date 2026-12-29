import { ForwardMessage } from './ForwardMessage'
import { Demo } from './demo'
import { Copy, Reply, SmilePlus } from 'lucide-react'
import { useContext, useEffect, useRef, useState } from 'react'
import { Forward, Pencil, Trash2 } from 'lucide-react'
import {
  actionResult,
  changedMessage,
  editDeadline,
  messageOptions,
  quoteExcerpt,
  type Chat,
  type Message,
  type MessageAction,
} from '@sift/shared'
import { linkRequest } from './linkRequest'
import { Modal } from './ui'

export function MessageActions({
  anchor,
  message,
  name,
  online,
  writable,
  close,
  changed,
  quote,
  react,
  forwarded,
}: {
  forwarded: (chat: Chat) => void
  quote?: () => void
  react?: () => void
  message: Message
  name: string
  online: boolean
  writable: boolean
  close: () => void
  changed: (message: Message) => void
  anchor?: HTMLElement
}) {
  const demo = useContext(Demo)
  const [copyFailed, failed] = useState(false)
  const [mode, setMode] = useState<MessageAction['action'] | 'menu'>('menu')
  const [text, edit] = useState(message.text)
  const [state, status] = useState<'ready' | 'working' | 'unknown' | 'rejected'>('ready')
  const busy = useRef(false)
  const options = messageOptions(message)
  const deadline = editDeadline(message)
  const [expired, setExpired] = useState(() => Date.now() >= deadline)
  useEffect(() => {
    if (!options.edit || expired) return
    const timer = window.setTimeout(() => setExpired(true), Math.max(0, deadline - Date.now()))
    return () => window.clearTimeout(timer)
  }, [deadline, expired, options.edit])
  const expiryNotice = 'The 15-minute edit window has closed.'
  const titles = {
    menu: 'Message actions',
    edit: 'Edit message',
    delete: demo ? 'Delete this demo message?' : 'Delete for everyone?',
  }
  async function submit() {
    if (mode === 'forward') return
    if (!online || (!demo && !navigator.onLine) || busy.current || mode === 'menu') return
    if (mode === 'edit' && Date.now() >= deadline) {
      setExpired(true)
      return
    }
    const source = {
      chatId: message.chatId,
      messageId: message.id,
      expected: message.text,
      operationId: crypto.randomUUID(),
    }
    if (!writable) return
    const request: MessageAction =
      mode === 'edit' ? { ...source, action: mode, text: text.trim() } : { ...source, action: mode }
    busy.current = true
    status('working')
    try {
      if (demo) demo.action(request)
      else actionResult.parse(await (await linkRequest('action', request)).json())
      changed(changedMessage(message, mode === 'edit' ? text.trim() : undefined))
      close()
    } catch (error) {
      status(typeof error === 'number' && error >= 400 && error < 500 ? 'rejected' : 'unknown')
    }
  }
  if (mode === 'forward')
    return <ForwardMessage message={message} close={close} online={online} forwarded={forwarded} />
  const disabled =
    !online ||
    !writable ||
    (mode === 'edit' && (expired || !text.trim() || text.trim() === message.text))
  return (
    <Modal
      title={titles[mode]}
      anchor={mode === 'menu' ? anchor : undefined}
      onClose={() => {
        if (state !== 'working') close()
      }}
    >
      {mode !== 'menu' && (
        <blockquote className="reaction-preview" dir="auto">
          {quoteExcerpt(message.text)}
        </blockquote>
      )}
      {state === 'working' ? (
        <p role="status">Waiting for WhatsApp…</p>
      ) : state === 'unknown' ? (
        <p role="alert">Couldn’t confirm this action. Check WhatsApp before trying again.</p>
      ) : state === 'rejected' ? (
        <p role="alert">
          The action was declined. Refresh the conversation and check the message and your
          permissions.
        </p>
      ) : mode === 'menu' ? (
        <div className="organize-actions">
          {quote && (
            <button onClick={quote}>
              <Reply />
              Reply
            </button>
          )}
          {react && (
            <button onClick={react}>
              <SmilePlus />
              React
            </button>
          )}
          {message.type === 'text' && (
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(message.text)
                  close()
                } catch {
                  failed(true)
                }
              }}
            >
              <Copy />
              Copy text
            </button>
          )}
          {copyFailed && (
            <small role="alert">Clipboard unavailable. Select the text to copy it.</small>
          )}
          {options.forward && !demo?.full() && (
            <button onClick={() => setMode('forward')}>
              <Forward />
              Forward message
            </button>
          )}
          {writable && options.edit && !expired && (
            <button onClick={() => setMode('edit')}>
              <Pencil />
              Edit message
            </button>
          )}
          {writable && options.delete && (
            <button onClick={() => setMode('delete')}>
              <Trash2 />
              {demo ? 'Delete message' : 'Delete for everyone'}
            </button>
          )}
          {writable && options.edit && expired && (
            <small role="status" className="px-3">
              {expiryNotice}
            </small>
          )}
        </div>
      ) : (
        <>
          {mode === 'edit' ? (
            <>
              <textarea
                className="edit-message"
                autoFocus
                aria-label="Edited text"
                dir="auto"
                maxLength={4096}
                value={text}
                onChange={(e) => edit(e.target.value)}
              />
              <p role="status">
                {expired
                  ? expiryNotice + ' You can still copy your draft.'
                  : 'You can edit a message for 15 minutes after sending it.'}
              </p>
            </>
          ) : demo ? (
            <p>
              Remove this message from your demo conversation with <bdi>{name}</bdi>?
            </p>
          ) : (
            <p>
              Ask WhatsApp to remove this message for everyone in <bdi>{name}</bdi>. People may
              already have seen or saved it. This cannot be undone.
            </p>
          )}
          <div className="flex items-baseline justify-end gap-5">
            <button onClick={() => setMode('menu')}>Back</button>
            <button
              className="confirm disabled:opacity-50"
              disabled={disabled}
              onClick={() => void submit()}
            >
              {mode === 'edit' ? 'Save edit' : demo ? 'Delete message' : 'Delete for everyone'}
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}
