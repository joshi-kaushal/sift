import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, CheckCircle2, LogOut, ShieldCheck, Smartphone } from 'lucide-react'
import { linkSchema, ownerSchema, type LinkState } from '@sift/shared'
import { Modal } from './ui'
import { InstallButton } from './Install'
import { TrustedBrowsers } from './TrustedBrowsers'
import { PhoneLink } from './PhoneLink'
import './pairing.css'

import { linkRequest as request } from './linkRequest'
import { Personal } from './Personal'
import { useReplies } from './useReplies'
import { ReadPrivacy, useReadPrivacy } from './readPrivacy'
type Owner = ReturnType<typeof ownerSchema.parse>

export function Pairing() {
  const privacy = useReadPrivacy()
  const { beginPoll } = privacy
  const replies = useReplies()
  const clearReplies = replies.clear
  const [reachable, reach] = useState(true)
  const [owner, account] = useState<Owner>()
  const [state, update] = useState<LinkState>()
  const [qr, image] = useState<string>()
  const [sharing, show] = useState(false)
  const [warning, warn] = useState('')
  const [busy, working] = useState(false)
  const signingIn = useRef(false)
  const authenticator = useRef<HTMLInputElement>(null)
  const [confirm, confirmUnlink] = useState(false)
  const [browsing, browse] = useState(false)
  const [resuming, resume] = useState(false)
  const [updateAvailable, setUpdateAvailable] = useState(false)
  const [attempt, retry] = useState(0)
  const signedIn = owner?.signedIn
  useEffect(() => {
    document.title = 'Sift'
    let stopped = false
    let timer: number
    let url = ''
    function clearQR() {
      if (url) URL.revokeObjectURL(url)
      url = ''
      image(undefined)
    }
    let refreshed = 0
    async function refresh() {
      if (stopped) return
      if (document.hidden) {
        clearQR()
        return
      }
      try {
        const applyReads = beginPoll()
        const response = await request(signedIn ? 'session' : 'owner')
        if (stopped) return
        const serving = response.headers.get('X-Sift-Build')
        const loaded = document.documentElement.dataset.build
        if (serving && loaded) setUpdateAvailable(serving !== loaded)
        if (!signedIn) {
          const result = ownerSchema.parse(await response.json())
          if (!stopped) {
            account(result)
            if (result.signedIn && result.trusted) browse(true)
          }
          return
        }
        const result = linkSchema.parse(await response.json())
        if (stopped) return
        if (document.hidden) return
        resume(false)
        applyReads(result.reads)
        update(result.state)
        reach(true)
        if (result.state === 'unlinked' || result.state === 'scan' || result.state === 'stopped')
          clearReplies()
        if (result.state !== 'connected') browse(false)
        if (result.state !== 'scan') {
          clearQR()
          if (result.state === 'connected') show(false)
        } else if (sharing && (!url || Date.now() - refreshed > 10000)) {
          const file = await (await request('qr')).blob()
          if (stopped || document.hidden) return
          clearQR()
          url = URL.createObjectURL(file)
          refreshed = Date.now()
          image(url)
        }
      } catch (error) {
        if (stopped) return
        clearQR()
        reach(false)
        if (error === 401) {
          browse(false)
          clearReplies()
          account(undefined)
          show(false)
          update(undefined)
          return
        }
      } finally {
        if (!stopped && signedIn) timer = window.setTimeout(refresh, 3500)
      }
    }
    function visibility() {
      if (document.hidden) {
        clearQR()
        show(false)
        if (signedIn) {
          resume(true)
          document.querySelectorAll('audio, video').forEach((el) => {
            if (el instanceof HTMLMediaElement) el.pause()
          })
        }
      }
      // Invalidate any in-flight poll. Only a fresh session may reveal the inbox.
      retry((n) => n + 1)
    }
    document.addEventListener('visibilitychange', visibility)
    void refresh()
    return () => {
      stopped = true
      clearTimeout(timer)
      if (url) URL.revokeObjectURL(url)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [signedIn, sharing, attempt, clearReplies, beginPoll])
  async function act(path: string, data: object) {
    working(true)
    warn('')
    try {
      await request(path, data)
      if (path === 'login') {
        reach(true)
        account({ setup: false, signedIn: true, totp: owner?.totp })
      } else if (path === 'start') show(false)
      else {
        clearReplies()
        account(undefined)
        show(false)
        update(undefined)
        image(undefined)
        confirmUnlink(false)
      }
      retry((n) => n + 1)
    } catch (error) {
      if (path === 'login' && authenticator.current) {
        authenticator.current.value = ''
        authenticator.current.focus()
      }
      if (error === 401 && path !== 'login') {
        clearReplies()
        account(undefined)
        show(false)
        image(undefined)
        update(undefined)
      }
      warn(
        error === 429
          ? 'Too many attempts. Wait a minute.'
          : error === 401
            ? owner?.totp
              ? 'Check your passphrase and use a fresh authenticator code.'
              : 'Check your passphrase and setup code.'
            : 'Couldn’t complete that request. Check the device status before trying again.',
      )
    } finally {
      working(false)
    }
  }
  function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (signingIn.current) return
    signingIn.current = true
    const values = new FormData(event.currentTarget)
    void act('login', {
      code: values.get('code')?.toString().trim(),
      otp: values.get('otp')?.toString().trim(),
      trust: values.has('trust') || undefined,
      passphrase: values.get('passphrase'),
    }).finally(() => {
      signingIn.current = false
    })
  }
  const connected = state === 'connected'
  if (signedIn && connected && browsing)
    return (
      <ReadPrivacy.Provider value={privacy}>
        <Personal
          connected={reachable && !resuming}
          replies={replies}
          close={() => browse(false)}
        />
        {resuming && (
          <div className="resume-check" role="status">
            {reachable ? (
              'Checking connection…'
            ) : (
              <>
                Reconnecting to Sift…
                <button className="pair-secondary" onClick={() => retry((n) => n + 1)}>
                  Try again
                </button>
              </>
            )}
          </div>
        )}
      </ReadPrivacy.Provider>
    )
  return (
    <main className="pairing">
      <section className="pair-card">
        <div className="pair-brand">
          <img src="/sift.svg" alt="" width="32" />
          <div>
            Sift
            {!signedIn && <small>Make messaging boring again!</small>}
          </div>
        </div>
        {updateAvailable && (
          <div className="pair-note mb-5" role="status">
            <div>
              <strong>A Sift update is ready</strong>
              <p>Reload to use the latest features. Copy any unsent drafts first.</p>
              <button className="pair-secondary" onClick={() => window.location.reload()}>
                Reload Sift
              </button>
            </div>
          </div>
        )}
        {!owner ? (
          <>
            <h1>Owner access</h1>
            <button className="pair-secondary" onClick={() => retry((n) => n + 1)}>
              Check connection
            </button>
          </>
        ) : !signedIn ? (
          <form onSubmit={signIn}>
            <h1>{owner.setup ? 'Set up owner access' : 'Welcome back'}</h1>
            <p>
              {owner.setup
                ? 'Use the one-time code on this computer and choose a new passphrase for Sift.'
                : owner.totp
                  ? 'Enter your passphrase and a code from your authenticator app.'
                  : 'Enter your passphrase to open Sift.'}
            </p>
            {owner.setup && (
              <label>
                Setup code
                <input name="code" type="password" required autoComplete="off" maxLength={96} />
                <small>Stored in .local/pairing/setup-code.txt</small>
              </label>
            )}
            <label>
              {owner.setup ? 'New Sift passphrase' : 'Sift passphrase'}
              <input
                type="password"
                name="passphrase"
                minLength={14}
                maxLength={256}
                required
                autoComplete={owner.setup ? 'new-password' : 'current-password'}
              />
              {owner.setup && (
                <small>At least 14 characters. Use a separate passphrase for Sift.</small>
              )}
            </label>
            {owner.totp && (
              <label className="trust-browser">
                <input name="trust" type="checkbox" disabled={busy} />
                <span>
                  Trust this browser for 90 days
                  <small>Anyone with access to this browser can read and send messages.</small>
                </span>
              </label>
            )}
            {owner.totp && (
              <label htmlFor="authenticator">
                Authenticator code
                <input
                  id="authenticator"
                  name="otp"
                  ref={authenticator}
                  readOnly={busy}
                  onChange={({ currentTarget: field }) => {
                    if (field.value.length === 6 && field.form?.checkValidity())
                      field.form.requestSubmit()
                  }}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  pattern="[0-9]{6}"
                  maxLength={6}
                  placeholder="6-digit code"
                  aria-describedby="code-help"
                />
                <small id="code-help">Sift signs in when you enter the sixth digit.</small>
              </label>
            )}
            <button className="pair-action" disabled={busy}>
              {owner.setup ? 'Create passphrase' : 'Sign in'} <ArrowRight size={19} />
            </button>
          </form>
        ) : (
          <>
            {connected ? (
              <>
                <CheckCircle2 className="pair-icon" />
                <h1>WhatsApp connected</h1>
                <p>
                  Read receipts start on for personal and group chats across your Sift browsers.
                  Senders, including group members, may see when you read their texts. Turn either
                  switch off in Settings → Privacy before opening a chat.
                </p>
                <p>Sift counts arrivals it sees, so its badges may differ from your phone’s.</p>
                <button className="pair-action" onClick={() => browse(true)}>
                  Open personal chats <ArrowRight size={19} />
                </button>
              </>
            ) : (
              <>
                <h1>Link WhatsApp</h1>
                {!reachable && !state ? (
                  <p className="pair-note" role="status">
                    Couldn’t reach the WhatsApp gateway. Sift will retry automatically.
                  </p>
                ) : state === 'failed' ? (
                  <>
                    <p className="pair-note">
                      The connection failed. Check WhatsApp for restrictions first. You can restart
                      this session without unlinking the device.
                    </p>
                    <button
                      className="pair-action"
                      disabled={busy}
                      onClick={() => act('start', { spareAccount: true })}
                    >
                      <Smartphone size={20} /> {busy ? 'Restarting…' : 'Retry connection'}
                    </button>
                  </>
                ) : state === 'unlinked' || state === 'stopped' ? (
                  <>
                    <div className="pair-note">
                      <ShieldCheck />
                      <p>
                        This unofficial integration can lead to account restrictions. Keep your
                        primary account unlinked. The server can read and store decrypted messages.
                        History limits are best effort.
                      </p>
                    </div>
                    <p className="mt-4">Continue to link by phone number or QR code.</p>
                    <button
                      className="pair-action"
                      disabled={busy}
                      onClick={() => act('start', { spareAccount: true })}
                    >
                      <Smartphone size={20} />
                      Link account
                    </button>
                  </>
                ) : state === 'scan' ? (
                  <>
                    {sharing ? (
                      <>
                        <div className="qr">
                          {qr ? (
                            <img alt="Scan with WhatsApp to link this device" src={qr} />
                          ) : (
                            <span>Preparing QR code…</span>
                          )}
                        </div>
                        <p>
                          In WhatsApp, open <strong>Linked devices</strong>, choose{' '}
                          <strong>Link a device</strong> and scan this code from a second screen.
                          Keep the QR private.
                        </p>
                        <button
                          className="pair-secondary"
                          onClick={() => {
                            show(false)
                            image(undefined)
                          }}
                        >
                          Use phone number instead
                        </button>
                      </>
                    ) : (
                      <PhoneLink showQR={() => show(true)} />
                    )}
                  </>
                ) : (
                  <p className="pair-note" role="status">
                    <Smartphone />
                    {state === 'starting'
                      ? 'Starting the linked device…'
                      : state === 'attention'
                        ? 'Check your phone for a confirmation request.'
                        : 'Checking gateway connection…'}
                  </p>
                )}
              </>
            )}
            {owner.totp && !sharing && <TrustedBrowsers />}
            <div className="pair-footer">
              <button className="pair-secondary" disabled={busy} onClick={() => act('signout', {})}>
                <LogOut size={16} />
                Sign out
              </button>
              {!sharing && !confirm && <InstallButton compact />}
              {state && state !== 'unlinked' && state !== 'stopped' && (
                <button className="pair-secondary" onClick={() => confirmUnlink(true)}>
                  Unlink device
                </button>
              )}
            </div>
          </>
        )}
        {warning && <p role="alert">{warning}</p>}
        {owner && !signedIn && <InstallButton compact />}
      </section>
      {confirm && signedIn && (
        <Modal title="Unlink this device?" onClose={() => confirmUnlink(false)}>
          <p>
            This ends the WhatsApp link, removes the gateway session data and signs all browsers out
            of Sift. The official phone app stays connected.
          </p>
          <button
            className="confirm"
            disabled={busy}
            onClick={() => act('unlink', { confirm: 'unlink' })}
          >
            Unlink device
          </button>
        </Modal>
      )}
    </main>
  )
}
