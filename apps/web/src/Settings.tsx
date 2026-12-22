import { useContext, useEffect, useRef, useState } from 'react'
import { ReadPrivacy } from './readPrivacy'
import {
  AudioLines,
  Bell,
  CheckCheck,
  ChevronRight,
  EyeOff,
  History,
  Info,
  Keyboard,
  MessagesSquare,
  Monitor,
  Moon,
  Settings,
  Smile,
  Sun,
} from 'lucide-react'
import { Button, Modal } from './ui'
import { InstallButton } from './Install'
import { Notifications } from './Notifications'
import { useShortcuts } from './shortcuts'

const themes = [
  ['Light', Sun],
  ['Dark', Moon],
  ['System', Monitor],
] as const
type Theme = (typeof themes)[number][0]

export function initializeTheme() {
  let theme: Theme = 'System'
  try {
    const saved = localStorage.getItem('theme')
    if (saved === 'Light' || saved === 'Dark') theme = saved
  } catch {
    // The inbox still works when the browser blocks storage.
  }
  document.documentElement.dataset.theme = theme
}

function Appearance() {
  const [theme, select] = useState(() => document.documentElement.dataset.theme ?? 'System')
  const [temporary, warn] = useState(false)
  function apply(value: Theme) {
    select(value)
    document.documentElement.dataset.theme = value
    try {
      localStorage.setItem('theme', value)
      warn(false)
    } catch {
      warn(true)
    }
  }
  return (
    <fieldset>
      <legend className="font-semibold">Appearance</legend>
      <div className="theme-options">
        {themes.map(([name, Icon]) => (
          <button key={name} aria-pressed={theme === name} onClick={() => apply(name)}>
            <span aria-hidden="true" className="theme-preview" data-choice={name} />
            <Icon size={15} />
            {name}
          </button>
        ))}
      </div>
      <p role="status">
        {temporary
          ? 'Your browser blocked saving. This theme lasts until you reload.'
          : theme === 'System'
            ? 'Follows the light or dark setting on this device.'
            : 'Applies only in this browser.'}
      </p>
    </fieldset>
  )
}

const issues = [
  [
    Smile,
    'Missing reactions',
    'Sift can miss reactions added, changed or removed while disconnected. Chat history can’t fill those gaps. Check WhatsApp for the latest reactions.',
  ],
  [
    AudioLines,
    'Sent audio files',
    'An audio attachment you sent may fail to reopen. Try opening it on your phone or use the original file.',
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

export function SettingsButton({ mock = false }: { mock?: boolean }) {
  const [page, show] = useState<
    'Settings' | 'Known issues' | 'Notifications' | 'Keyboard shortcuts'
  >()
  const launcher = useRef<HTMLElement | null>(null)
  useShortcuts({
    '/'() {
      launcher.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null
      show('Keyboard shortcuts')
    },
  })
  useEffect(() => {
    if (!page) launcher.current?.focus()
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
          show('Settings')
        }}
      >
        <Settings size={21} />
      </Button>
      {page && (
        <Modal
          key={page}
          title={page}
          onClose={() => show(undefined)}
          onBack={page !== 'Settings' ? () => show('Settings') : undefined}
        >
          {page === 'Notifications' ? (
            <Notifications />
          ) : page === 'Known issues' ? (
            <KnownIssues />
          ) : page === 'Keyboard shortcuts' ? (
            <ShortcutGuide mock={mock} />
          ) : (
            <>
              <Appearance />
              {mock ? (
                <>
                  <h3 className="mt-6">Mock mode</h3>
                  <p>
                    These conversations are fictional. Messages stay in memory on this server until
                    it restarts. Reloading clears drafts. WhatsApp is disconnected.
                  </p>
                </>
              ) : (
                <>
                  <section className="settings-privacy">
                    <h3 className="flex items-center gap-2">
                      <EyeOff size={18} /> Privacy
                    </h3>
                    <ReadControls />
                  </section>
                  <button className="settings-link" onClick={() => show('Notifications')}>
                    <Bell size={18} />
                    Notifications
                    <ChevronRight size={18} className="ml-auto" />
                  </button>
                  <button className="settings-link" onClick={() => show('Known issues')}>
                    <Info size={18} />
                    Known issues
                    <ChevronRight size={18} className="ml-auto" />
                  </button>
                </>
              )}
              <button className="settings-link" onClick={() => show('Keyboard shortcuts')}>
                <Keyboard size={18} />
                Keyboard shortcuts
                <ChevronRight size={18} className="ml-auto" />
              </button>
              <InstallButton />
            </>
          )}
        </Modal>
      )}
    </>
  )
}
