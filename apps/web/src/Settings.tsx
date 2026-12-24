import { Demo } from './demo'
import { useContext, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ReadPrivacy } from './readPrivacy'
import {
  ArrowLeft,
  Bell,
  CheckCheck,
  CircleDashed,
  ChevronRight,
  EyeOff,
  History,
  Info,
  Keyboard,
  MessagesSquare,
  Palette,
  Settings,
  Smile,
  X,
} from 'lucide-react'
import { Button } from './ui'
import { InstallButton } from './Install'
import { Notifications } from './Notifications'
import { useShortcuts } from './shortcuts'
import { Appearance } from './Appearance'
import { useAppearance } from './themes'

const issues = [
  [
    CircleDashed,
    'Status replies',
    'Sift labels replies to WhatsApp status updates when the reply details are available. Open WhatsApp to see the story.',
  ],
  [
    EyeOff,
    'View once messages',
    'Sift shows a placeholder for view once messages and labels replies when WhatsApp includes that information. Only WhatsApp can open the original. Some messages may be missing from synced history.',
  ],
  [
    Smile,
    'Missing reactions',
    'Sift can miss reactions added, changed or removed while disconnected. Chat history can’t fill those gaps. Check WhatsApp for the latest reactions.',
  ],
  [
    MessagesSquare,
    'Unread counts',
    'Tab counts include chats with new messages Sift saw arrive. They can differ from WhatsApp, especially after a disconnect.',
  ],
  [
    CheckCheck,
    'Gray ticks',
    'A message can keep two gray ticks even when a later one turns blue. Sift only shows blue ticks when it gets a read confirmation for that message.',
  ],
  [
    History,
    'Older messages',
    'Only synced history is available here. If loading earlier messages stops, look for older texts on your phone.',
  ],
] as const

function KnownIssues() {
  return (
    <ul className="space-y-5">
      {issues.map(([Icon, heading, detail]) => (
        <li key={heading} className="flex gap-3">
          <Icon size={19} className="mt-0.5 text-[var(--accent)]" />
          <div>
            <h3>{heading}</h3>
            <p>{detail}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}

export function ReadControls() {
  const privacy = useContext(ReadPrivacy)
  if (!privacy) return null
  const { reads, saving, failed, change } = privacy
  return (
    <div>
      <p>
        Read receipts start on across your Sift browsers. When you reach the newest message in the
        active chat, Sift asks WhatsApp to mark fully visible incoming texts as read. Senders,
        including group members, may see that you’ve read them.
      </p>
      {reads &&
        (['personal', 'group'] as const).map((kind) => (
          <button
            key={kind}
            className="read-switch"
            role="switch"
            aria-checked={reads[kind]}
            disabled={saving || !!failed}
            onClick={() => void change({ kind, enabled: !reads[kind] })}
          >
            {kind === 'personal' ? 'Mark personal chats as read' : 'Mark group chats as read'}
            <span aria-hidden="true" />
          </button>
        ))}
      {failed && (
        <p role="alert">
          Couldn’t confirm that change. Receipts for {failed.kind} chats are paused in this window.
          Other browsers may still send them.{' '}
          <button className="underline" onClick={() => void change(failed)}>
            Retry saving
          </button>
        </p>
      )}
      {!reads && (
        <p role="status">Read settings unavailable. Receipts are paused in this window.</p>
      )}
      <p>When off, only Sift’s badge clears. Your WhatsApp settings stay the same.</p>
    </div>
  )
}

function ShortcutGuide({ mock }: { mock: boolean }) {
  const bindings = [
    ['Search chats', 'Ctrl + K'],
    ['Search messages across chats', 'Enter in chat search'],
    ['Move through chats', '↓ / ↑'],
    ['Open focused chat', 'Enter'],
    ...(!mock ? [['New chat', 'Ctrl + Shift + K']] : []),
    ['Search loaded messages', 'Ctrl + Shift + F'],
    ['Focus message box', 'Ctrl + .'],
    ['Send on desktop', 'Enter'],
    ['New line', 'Shift + Enter'],
    ['Dismiss or leave chat', 'Esc'],
    ['Keyboard shortcuts', 'Ctrl + /'],
  ]
  return (
    <>
      <p>On Mac, use ⌘ instead of Ctrl. Press ↓ in chat search to focus the first result.</p>
      <dl className="mt-4 space-y-3 text-sm">
        {bindings.map(([task, keys]) => (
          <div key={task} className="flex items-center justify-between gap-3">
            <dt>{task}</dt>
            <dd>
              <kbd className="whitespace-nowrap rounded bg-[var(--shade)] px-2 py-1 text-xs">
                {keys}
              </kbd>
            </dd>
          </div>
        ))}
      </dl>
    </>
  )
}

const sections = [
  ['Appearance', Palette],
  ['Notifications', Bell],
  ['Privacy', EyeOff],
  ['Keyboard shortcuts', Keyboard],
  ['Known issues', Info],
] as const
type Page = 'Settings' | (typeof sections)[number][0]

export function SettingsButton({ mock = false }: { mock?: boolean }) {
  const demo = useContext(Demo)
  const [page, show] = useState<Page>()
  const launcher = useRef<HTMLElement | null>(null)
  const panel = useRef<HTMLElement>(null)
  const depth = useRef(0)
  const appearance = useAppearance()

  // Only add browser history for phone navigation from the chat list.
  function open(next: Page) {
    if (
      (!page && !history.state?.thread && matchMedia('(max-width: 760px)').matches) ||
      (page === 'Settings' && depth.current === 1)
    ) {
      history.pushState({ settings: ++depth.current }, '')
    }
    show(next)
  }
  function close() {
    if (depth.current) history.go(-depth.current)
    else show(undefined)
  }
  function back() {
    if (depth.current === 2) history.back()
    else show('Settings')
  }
  useShortcuts({
    '/'() {
      launcher.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null
      open('Keyboard shortcuts')
    },
  })
  useLayoutEffect(() => {
    if (!page) {
      launcher.current?.focus({ preventScroll: true })
      launcher.current = null
      return
    }
    panel.current?.focus({ preventScroll: true })
    function pop() {
      if (depth.current === 2 && history.state?.settings === 1) {
        depth.current = 1
        show('Settings')
      } else {
        depth.current = 0
        show(undefined)
      }
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.repeat)
        return
      if (
        document.querySelector('[role="dialog"]:not(.settings-panel)') ||
        (event.target instanceof Element &&
          event.target.closest('[role="dialog"]:not(.settings-panel)'))
      )
        return
      event.preventDefault()
      close()
    }
    window.addEventListener('popstate', pop)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('popstate', pop)
      window.removeEventListener('keydown', escape)
    }
  }, [page])
  return (
    <>
      <Button
        className={mock ? 'ml-auto' : undefined}
        aria-label="Settings"
        title="Settings"
        aria-haspopup="dialog"
        onClick={(event) => {
          launcher.current = event.currentTarget
          open('Settings')
        }}
      >
        <Settings size={21} />
      </Button>
      {page &&
        createPortal(
          <section
            className="settings-panel"
            key={page}
            ref={panel}
            role="dialog"
            aria-label={page}
            tabIndex={-1}
          >
            <div className="settings-bar">
              <Button
                aria-label={page === 'Settings' ? 'Back to chats' : 'Back to settings'}
                onClick={page === 'Settings' ? close : back}
              >
                <ArrowLeft size={21} />
              </Button>
              <h2>{page}</h2>
              {page !== 'Settings' && (
                <Button aria-label="Close settings" onClick={close}>
                  <X size={19} />
                </Button>
              )}
            </div>
            <div className="settings-content">
              {page === 'Appearance' && <Appearance />}
              {page === 'Privacy' && <ReadControls />}
              {page === 'Notifications' && <Notifications />}
              {page === 'Known issues' && <KnownIssues />}
              {page === 'Keyboard shortcuts' && <ShortcutGuide mock={mock} />}
              {page === 'Settings' && (
                <>
                  <nav aria-label="Settings pages">
                    {sections.map(([name, Icon]) =>
                      mock && name !== 'Appearance' && name !== 'Keyboard shortcuts' ? null : (
                        <button
                          key={name}
                          className="settings-link"
                          aria-label={name}
                          onClick={() => open(name)}
                        >
                          <Icon size={20} />
                          <span>
                            {name}
                            {name === 'Appearance' && (
                              <small>
                                {appearance.palette} · {appearance.mode}
                                {appearance.dark && appearance.amoled ? ' · True black' : ''}
                              </small>
                            )}
                          </span>
                          <ChevronRight size={17} className="ml-auto" />
                        </button>
                      ),
                    )}
                    <InstallButton demo={!!demo} />
                  </nav>
                  {demo ? (
                    <section className="mock-info">
                      <h3>Fictional inbox</h3>
                      <p>
                        Replies are scripted. Messages and recordings stay in this tab until you
                        reset or reload. Only your appearance preferences can persist.
                      </p>
                    </section>
                  ) : (
                    mock && (
                      <section className="mock-info">
                        <h3>Mock mode</h3>
                        <p>
                          These conversations are fictional. Messages stay in memory on this server
                          until it restarts. Reloading clears drafts. WhatsApp is disconnected.
                        </p>
                      </section>
                    )
                  )}
                </>
              )}
            </div>
          </section>,
          document.body,
        )}
    </>
  )
}
