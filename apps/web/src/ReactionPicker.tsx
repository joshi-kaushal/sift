import { EmojiPalette } from './EmojiPalette'
import { Demo } from './demo'
import { useContext, useRef, useState } from 'react'
import { reactions, reactionResult, type Message } from '@sift/shared'
import { linkRequest } from './linkRequest'
import { Modal } from './ui'

export function ReactionPicker({
  anchor,
  message,
  online,
  close,
  changed,
}: {
  message: Message
  online: boolean
  close: () => void
  changed: (reaction: string) => void
  anchor?: HTMLElement
}) {
  const [status, setStatus] = useState<'ready' | 'sending' | 'unknown'>('ready')
  const [expanded, expand] = useState(false)
  const demo = useContext(Demo)
  const submitted = useRef(false)
  async function send(reaction: string) {
    if (!online || (reaction && reaction === message.myReaction)) return
    if (demo) {
      demo.react(message, reaction)
      changed(reaction)
      close()
      return
    }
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
    <Modal anchor={expanded ? undefined : anchor} title="React to message" onClose={close}>
      <blockquote className="reaction-preview">{message.text}</blockquote>
      {status === 'ready' ? (
        <>
          {!online && <p>Offline. Reconnect to react.</p>}
          {expanded ? (
            <EmojiPalette choose={(value) => void send(value)} />
          ) : (
            <>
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
              <button className="remove-reaction" disabled={!online} onClick={() => expand(true)}>
                More emoji
              </button>
            </>
          )}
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
