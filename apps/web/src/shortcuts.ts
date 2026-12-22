import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  type KeyboardEvent as ReactKeyEvent,
} from 'react'

type Shortcut = 'k' | 'Shift+k' | 'Shift+f' | '.' | '/' | 'Escape'

// Each mounted view owns only its commands. Dialogs and inline pickers get first refusal.
export function useShortcuts(commands: Partial<Record<Shortcut, () => void>>) {
  const handle = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.altKey) return
    const modified = event.ctrlKey !== event.metaKey
    const escape = event.key === 'Escape' && !event.ctrlKey && !event.metaKey && !event.shiftKey
    if (!modified && !escape) return
    const key = escape ? 'Escape' : (event.shiftKey ? 'Shift+' : '') + event.key.toLowerCase()
    const command = commands[key as Shortcut]
    if (
      !command ||
      document.querySelector('[role="dialog"]') ||
      (event.target instanceof Element && event.target.closest('[role="dialog"]'))
    )
      return
    event.preventDefault()
    if (!event.repeat) command()
  })
  useEffect(() => {
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [])
}

export function useChatNavigation(
  active: boolean,
  back: () => void,
  clearSearch: () => void,
  newChat?: () => void,
) {
  const search = useRef<HTMLInputElement>(null)
  const returning = useRef(false)
  function focusSearch() {
    search.current?.focus()
    search.current?.select()
  }
  function leaveChat(focusList = false) {
    returning.current = focusList
    back()
  }
  // On small screens the list becomes visible again only after browser back completes.
  useLayoutEffect(() => {
    if (!active && returning.current) {
      returning.current = false
      focusSearch()
    }
  }, [active])
  useShortcuts({
    k() {
      if (active && !search.current?.getClientRects().length) {
        leaveChat(true)
      } else focusSearch()
    },
    'Shift+k': newChat,
  })

  function navigate(event: ReactKeyEvent<HTMLElement>) {
    if (
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return
    const target = event.target
    if (
      !(target instanceof HTMLElement) ||
      (target !== search.current && !target.matches('.chat-row,.message-hit'))
    )
      return
    if (event.key === 'Escape' && search.current?.value) {
      event.preventDefault()
      clearSearch()
      focusSearch()
      return
    }
    if (event.key === 'Enter' && target === search.current && !event.repeat) {
      event.currentTarget.querySelector<HTMLButtonElement>('.search-all')?.click()
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const rows = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('.chat-row,.message-hit'),
    )
    const index = rows.indexOf(target)
    event.preventDefault()
    if (event.key === 'ArrowDown') rows[index + 1]?.focus()
    else if (index <= 0) focusSearch()
    else rows[index - 1]?.focus()
  }
  return { search, navigate, leaveChat }
}
