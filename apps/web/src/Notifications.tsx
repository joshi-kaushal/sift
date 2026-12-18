import { useEffect, useState } from 'react'
import { notificationStatus, type NotificationSettings } from '@sift/shared'
import { linkRequest } from './linkRequest'

const controls = [
  ['personal', 'Personal chats'],
  ['group', 'Group chats'],
  ['preview', 'Show message previews'],
] as const

async function load() {
  return notificationStatus.parse(await (await linkRequest('notifications')).json())
}

async function subscribe(publicKey: string) {
  const registration = await navigator.serviceWorker.getRegistration()
  if (!registration?.active) throw Error()
  const manager = registration.pushManager
  let current = await manager.getSubscription()
  const key = Uint8Array.from(atob(publicKey.replace(/-/g, '+').replace(/_/g, '/')), (c) =>
    c.charCodeAt(0),
  )
  const previous = current?.options.applicationServerKey
  if (current && previous && !new Uint8Array(previous).every((b, i) => key[i] === b)) {
    await current.unsubscribe()
    current = null
  }
  const subscription =
    current ?? (await manager.subscribe({ userVisibleOnly: true, applicationServerKey: key }))
  const { endpoint, keys } = subscription.toJSON()
  if (!endpoint || !keys) throw Error()
  return { endpoint, keys }
}

export function Notifications() {
  const [saved, setSaved] = useState<Awaited<ReturnType<typeof load>>>()
  const [busy, setBusy] = useState(false)
  const [error, warn] = useState('')
  const [attempt, retry] = useState(0)
  const supported =
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window &&
    typeof Notification.requestPermission === 'function'
  useEffect(() => {
    let stopped = false
    load()
      .then((value) => {
        if (!stopped) setSaved(value)
      })
      .catch(() => {
        if (!stopped) warn('Couldn’t load notification settings.')
      })
    return () => {
      stopped = true
    }
  }, [attempt])

  async function toggle(field: keyof NotificationSettings) {
    if (!saved?.publicKey || busy) return
    const next = {
      personal: saved.personal,
      group: saved.group,
      preview: saved.preview,
      [field]: !saved[field],
    }
    const enabled = next.personal || next.group
    if (!enabled) next.preview = false
    setBusy(true)
    warn('')
    try {
      if (enabled && Notification.permission !== 'granted') {
        const permission =
          Notification.permission === 'denied' ? 'denied' : await Notification.requestPermission()
        if (permission !== 'granted') {
          warn(
            permission === 'denied'
              ? 'Notifications are blocked. Allow them in your browser’s site settings.'
              : 'Permission wasn’t granted. Your switches are unchanged.',
          )
          return
        }
      }
      const subscription = enabled ? await subscribe(saved.publicKey) : undefined
      const res = await linkRequest('notifications', { ...next, subscription })
      setSaved(notificationStatus.parse(await res.json()))
      if (!enabled && supported) {
        const reg = await navigator.serviceWorker.getRegistration()
        const sub = await reg?.pushManager.getSubscription()
        await sub?.unsubscribe().catch(() => {})
      }
    } catch {
      warn('Couldn’t confirm the change. Recheck your switches before leaving.')
      retry((n) => n + 1)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div>
      <p>
        Silent alerts on this device when the inbox is closed, even after you close Sift. They stop
        when you sign out, your eight-hour session ends or the server restarts.
      </p>
      {saved && !saved.publicKey ? (
        <p role="status">This server hasn’t configured Web Push.</p>
      ) : saved && !supported ? (
        <p role="status">
          Web Push is unavailable here. On iPhone or iPad, add Sift to your Home Screen and open it
          there.
        </p>
      ) : saved ? (
        <>
          <section className="settings-privacy">
            {controls.map(([field, label]) => (
              <button
                key={field}
                role="switch"
                aria-checked={saved[field]}
                className="read-switch disabled:opacity-50"
                disabled={busy || (field === 'preview' && !saved.personal && !saved.group)}
                onClick={() => void toggle(field)}
              >
                {label}
                <span aria-hidden="true" />
              </button>
            ))}
            <p>Previews may show names and message text on your lock screen.</p>
          </section>
          <p>
            Muted and archived chats stay quiet. WhatsApp mutes don’t sync. Use the chat menu to
            mute in Sift.
          </p>
          {(saved.personal || saved.group) && Notification.permission !== 'granted' && (
            <p role="alert">
              Your browser has blocked delivery. Check this site’s notification permission.
            </p>
          )}
          {saved.failed && (
            <p role="alert">
              The last delivery failed. Check your connection and browser permissions.
            </p>
          )}
        </>
      ) : (
        !error && <p role="status">Checking notification settings…</p>
      )}
      {error && <p role="alert">{error}</p>}
      {!saved && error && (
        <button
          className="settings-link"
          onClick={() => {
            warn('')
            retry((n) => n + 1)
          }}
        >
          Try again
        </button>
      )}
    </div>
  )
}
