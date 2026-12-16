import { useRef, useState } from 'react'
import { reactions, reactionResult, type Message } from '@sift/shared'
import { linkRequest } from './linkRequest'
import { Modal } from './ui'

export function ReactionPicker({
  message,
  online,
  close,
  changed,
}: {
  message: Message
  online: boolean
  close: () => void
  changed: (reaction: string) => void
}) {
  const [status, setStatus] = useState<'ready' | 'sending' | 'unknown'>('ready')
  const submitted = useRef(false)
  async function send(reaction: string) {
    if (submitted.current || !online || !navigator.onLine) return
    submitted.current = true
    setStatus('sending')
    try {
      const response = await linkRequest('reaction', {
        chatId: message.chatId,
        messageId: message.id,
        reaction,
        operationId: crypto.randomUUID(),
      })
      reactionResult.parse(await response.json())
      changed(reaction)
      close()
    } catch {
      setStatus('unknown')
    }
  }
  return (
    <Modal title="React to message" onClose={close}>
      <blockquote className="reaction-preview">{message.text}</blockquote>
      {status === 'ready' ? (
        <>
          <p>
            {online
              ? 'Choose an emoji to send from your spare account.'
              : 'Offline. Reconnect to react.'}
          </p>
          <div className="reaction-options">
            {reactions.map((value) => (
              <button
                key={value}
                aria-label={'React with ' + value}
                aria-pressed={message.myReaction === value}
                disabled={!online || message.myReaction === value}
                onClick={() => void send(value)}
              >
                {value}
              </button>
            ))}
          </div>
          {message.myReaction && (
            <button className="remove-reaction" disabled={!online} onClick={() => void send('')}>
              Remove my reaction {message.myReaction}
            </button>
          )}
        </>
      ) : status === 'sending' ? (
        <p role="status">Updating reaction…</p>
      ) : (
        <p role="alert">Couldn’t confirm your reaction. Check WhatsApp before trying again.</p>
      )}
    </Modal>
  )
}
