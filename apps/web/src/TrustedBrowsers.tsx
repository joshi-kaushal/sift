import { useEffect, useState } from 'react'
import { MonitorSmartphone } from 'lucide-react'
import { browserList, trustLifetime, type BrowserList } from '@sift/shared'
import { linkRequest } from './linkRequest'
import { Modal } from './ui'

export function TrustedBrowsers() {
  const [open, show] = useState(false)
  return (
    <>
      <button className="pair-secondary mt-3" onClick={() => show(true)}>
        <MonitorSmartphone size={17} /> Trusted browsers
      </button>
      {open && <BrowserListDialog close={() => show(false)} />}
    </>
  )
}

function BrowserListDialog({ close }: { close: () => void }) {
  const [browsers, setBrowsers] = useState<BrowserList>()
  const [failed, fail] = useState(false)
  const [attempt, retry] = useState(0)
  const [confirm, select] = useState<string>()
  const [busy, working] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fail(false)
    void linkRequest('browsers', undefined, controller.signal)
      .then(async (response) => browserList.parse(await response.json()))
      .then((data) => {
        if (!controller.signal.aborted) setBrowsers(data)
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true)
      })
    return () => controller.abort()
  }, [attempt])
  async function revoke(id: string) {
    working(true)
    try {
      const res = await linkRequest('browsers/revoke', { id })
      setBrowsers(browserList.parse(await res.json()))
    } catch {
      fail(true)
    } finally {
      working(false)
      select(undefined)
    }
  }
  return (
    <Modal
      title="Trusted browsers"
      onClose={() => {
        if (!busy) close()
      }}
    >
      <p className="text-sm text-[var(--quiet)]">
        Use the sign-in time to identify a browser. Revoking its access keeps WhatsApp linked. To
        remove this browser, use Sign out on the device screen.
      </p>
      {failed ? (
        <p role="alert" className="mt-4">
          Couldn’t confirm browser access.{' '}
          <button className="underline" onClick={() => retry((n) => n + 1)}>
            Refresh list
          </button>
        </p>
      ) : !browsers ? (
        <p role="status" className="mt-4">
          Checking browsers…
        </p>
      ) : !browsers.length ? (
        <p role="status" className="mt-4">
          No trusted browsers.
        </p>
      ) : (
        <ul>
          {browsers.map(({ id, current, expiresAt }) => (
            <li key={id} className="mt-4 border-t border-[var(--line)] pt-3">
              <strong>{current ? 'This browser' : 'Other browser'}</strong>
              <p className="text-sm">
                Signed in {new Date(expiresAt - trustLifetime).toLocaleString()}
                <br />
                Expires {new Date(expiresAt).toLocaleDateString()}
              </p>
              {!current &&
                (confirm === id ? (
                  <div className="flex gap-4">
                    <button disabled={busy} onClick={() => select(undefined)}>
                      Cancel
                    </button>
                    <button
                      className="pair-secondary"
                      disabled={busy}
                      onClick={() => void revoke(id)}
                    >
                      {busy ? 'Signing out…' : 'Confirm sign out'}
                    </button>
                  </div>
                ) : (
                  <button className="pair-secondary" disabled={busy} onClick={() => select(id)}>
                    Revoke access
                  </button>
                ))}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
