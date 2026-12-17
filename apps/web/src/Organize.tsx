import { useState } from 'react'
import { Archive, ArchiveRestore, Bell, BellOff, Pin, PinOff } from 'lucide-react'
import {
  organizeResult,
  pinLimit,
  type Chat,
  type ChatCounts,
  type ChatPreferences,
} from '@sift/shared'
import { linkRequest } from './linkRequest'
import { Modal } from './ui'
import { Avatar } from './Avatar'

export function Organize({
  chat,
  online,
  close,
  saved,
}: {
  chat: Chat
  online: boolean
  close: () => void
  saved: (preferences: ChatPreferences, counts: ChatCounts) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const { pinned, muted, archived } = chat.preferences ?? {}
  async function change(setting: keyof ChatPreferences) {
    if (busy || !online) return
    setBusy(true)
    fail('')
    try {
      const response = await linkRequest('organize', {
        chatId: chat.id,
        setting,
        enabled: !chat.preferences?.[setting],
      })
      const result = organizeResult.parse(await response.json())
      saved(result.preferences, result.counts)
    } catch (reason) {
      fail(
        reason === 422 && setting === 'pinned'
          ? 'You can pin up to ' + pinLimit + ' chats. Unpin a chat first.'
          : 'Couldn’t confirm this change. Refresh chats to check.',
      )
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Organize chat"
      onClose={() => {
        if (!busy) close()
      }}
    >
      <div className="flex items-center gap-3 mb-5">
        <Avatar chat={chat} />
        <div className="min-w-0">
          <strong dir="auto" className="block truncate">
            {chat.name}
          </strong>
          <small className="text-[var(--quiet)]">Changes apply only in Sift.</small>
        </div>
      </div>
      <fieldset disabled={busy || !online} className="organize-actions">
        {!archived && (
          <button onClick={() => void change('pinned')}>
            {pinned ? <PinOff /> : <Pin />}
            <span>
              {pinned ? 'Unpin chat' : 'Pin chat'}
              <small>
                {pinned ? 'Return to recent activity order' : 'Keep at the top of your inbox'}
              </small>
            </span>
          </button>
        )}
        <button onClick={() => void change('muted')}>
          {muted ? <Bell /> : <BellOff />}
          <span>
            {muted ? 'Unmute chat' : 'Mute chat'}
            <small>
              {archived
                ? 'Applies when you return this chat to the inbox'
                : muted
                  ? 'Count new messages in the inbox again'
                  : 'Keep new messages out of the tab count'}
            </small>
          </span>
        </button>
        <button onClick={() => void change('archived')}>
          {archived ? <ArchiveRestore /> : <Archive />}
          <span>
            {archived ? 'Unarchive chat' : 'Archive chat'}
            <small>
              {archived
                ? 'Move back to your inbox'
                : pinned
                  ? 'Unpin and keep in Archived until restored'
                  : 'Keep in Archived until restored'}
            </small>
          </span>
        </button>
      </fieldset>
      {(!online || error) && (
        <p role="alert" className="notice">
          {!online ? 'Offline. Reconnect to organize chats.' : error}
        </p>
      )}
      {busy && (
        <p role="status" className="notice">
          Saving…
        </p>
      )}
    </Modal>
  )
}
