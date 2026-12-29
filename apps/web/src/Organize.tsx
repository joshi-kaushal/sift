import { Demo } from './demo'
import { useContext, useEffect, useRef, useState } from 'react'
import { Archive, ArchiveRestore, Bell, BellOff, Ellipsis, Pin, PinOff } from 'lucide-react'
import {
  organizeResult,
  pinLimit,
  type Chat,
  type ChatCounts,
  type ChatPreferences,
} from '@sift/shared'
import { linkRequest } from './linkRequest'
import { Button, Modal } from './ui'
import { ChatRow } from './ChatList'

export function OrganizedRow({
  chat,
  active,
  open,
  organize,
}: {
  chat: Chat
  active: boolean
  open: () => void
  organize: (anchor: HTMLElement) => void
}) {
  const demo = useContext(Demo)
  const trigger = useRef<HTMLButtonElement>(null)
  const press = useRef<{ id: number; x: number; y: number; timer: number } | null>(null)
  const suppressClick = useRef(false)
  function cancel() {
    if (press.current) window.clearTimeout(press.current.timer)
    press.current = null
  }
  useEffect(() => cancel, [])
  function showMenu() {
    cancel()
    suppressClick.current = true
    if (trigger.current) organize(trigger.current)
  }
  return (
    <div
      className="organized-row"
      onContextMenu={(event) => {
        event.preventDefault()
        showMenu()
      }}
      onPointerDown={(event) => {
        cancel()
        suppressClick.current = false
        if (!event.isPrimary || event.button !== 0) return
        press.current = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          timer: window.setTimeout(showMenu, 500),
        }
      }}
      onPointerMove={(event) => {
        const start = press.current
        if (
          start?.id === event.pointerId &&
          Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10
        ) {
          cancel()
          suppressClick.current = true
        }
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onPointerLeave={cancel}
      onDragStart={(event) => event.preventDefault()}
      onMouseDownCapture={(event) => {
        // A touch hold can synthesize a mouse press on release and steal focus from the popover.
        if (suppressClick.current) event.preventDefault()
      }}
      onClickCapture={(event) => {
        // A long press can finish with a synthetic click. Keep keyboard activation intact.
        if (suppressClick.current && event.detail !== 0) {
          event.preventDefault()
          event.stopPropagation()
        }
      }}
    >
      <ChatRow chat={chat} active={active} open={open} readOnly={!demo} />
      <Button
        className="organize-button"
        ref={trigger}
        aria-label={'Organize ' + chat.name}
        aria-haspopup="dialog"
        title="Organize chat"
        onClick={(event) => organize(event.currentTarget)}
      >
        <Ellipsis size={19} />
      </Button>
    </div>
  )
}

export function Organize({
  anchor,
  chat,
  online,
  close,
  saved,
}: {
  chat: Chat
  online: boolean
  close: () => void
  saved: (preferences: ChatPreferences, counts: ChatCounts) => void
  anchor: HTMLElement
}) {
  const demo = useContext(Demo)
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const { pinned, muted, archived } = chat.preferences ?? {}
  async function change(setting: keyof ChatPreferences) {
    if (busy || !online) return
    setBusy(true)
    fail('')
    try {
      if (demo) {
        demo.organize(chat.id, setting)
        const current = (await demo.chats()).find((c) => c.id === chat.id)!
        saved(current.preferences!, { personal: 0, group: 0 })
        return
      }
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
      title={chat.name}
      anchor={anchor}
      onClose={() => {
        if (!busy) close()
      }}
    >
      <small className="block px-3 pb-2 text-[var(--quiet)]">Changes apply only in Sift.</small>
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
                  : 'Skip notifications and the tab count in Sift'}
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
