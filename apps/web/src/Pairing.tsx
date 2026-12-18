import { useEffect, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  LockKeyhole,
  LogOut,
  ShieldCheck,
  Smartphone,
} from 'lucide-react'
import { linkSchema, ownerSchema, type LinkState } from '@sift/shared'
import { Modal } from './ui'
import { InstallButton } from './Install'
import { PhoneLink } from './PhoneLink'
import './pairing.css'

import { linkRequest as request } from './linkRequest'
import { Personal } from './Personal'
import { useReplies } from './useReplies'
import { ReadPrivacy, useReadPrivacy } from './readPrivacy'
type Owner = { setup: boolean; signedIn: boolean }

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
  const [confirm, confirmUnlink] = useState(false)
  const [browsing, browse] = useState(false)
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
          if (!stopped) account(result)
          return
        }
        const result = linkSchema.parse(await response.json())
        if (stopped) return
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
        browse(false)
      } else retry((n) => n + 1)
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
      if (path === 'login') account({ setup: false, signedIn: true })
      else if (path === 'start') show(false)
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
            ? 'Check your passphrase and setup code.'
            : 'Couldn’t complete that request. Check the device status before trying again.',
      )
    } finally {
      working(false)
    }
  }
  function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    void act('login', {
      code: values.get('code')?.toString().trim(),
      passphrase: values.get('passphrase'),
    })
  }
  const connected = state === 'connected'
  if (signedIn && connected && browsing)
    return (
      <ReadPrivacy.Provider value={privacy}>
        <Personal connected={reachable} replies={replies} close={() => browse(false)} />
      </ReadPrivacy.Provider>
    )
  return (
    <main className="pairing">
      <section className="pair-card">
        <div className="pair-brand">
          <img src="/sift.svg" alt="" width="32" />
          Sift <span>Test device</span>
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
                : 'Sign in to manage your spare WhatsApp account.'}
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
            <button className="pair-action" disabled={busy}>
              {owner.setup ? 'Create passphrase' : 'Sign in'} <ArrowRight size={19} />
            </button>
          </form>
        ) : (
          <>
            {connected ? (
              <>
                <CheckCircle2 className="pair-icon" />
                <h1>Spare account connected</h1>
                <p>
                  Messages go to WhatsApp from your spare account. Read receipts start on for
                  personal and group chats. Senders may see when you read their texts. Review
                  Settings → Privacy before opening a conversation.
                </p>
                <p>
                  Tab badges count chats with new messages observed in Sift. Your phone’s unread
                  count may differ.
                </p>
                <button className="pair-action" onClick={() => browse(true)}>
                  Open personal chats <ArrowRight size={19} />
                </button>
              </>
            ) : (
              <>
                <h1>Link your spare account</h1>
                <p>
                  Switch to your spare number in WhatsApp first. Keep your primary account unlinked.
                </p>
                {state === 'failed' ? (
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
                        This unofficial integration can lead to account restrictions. The local
                        gateway can read and store decrypted messages. History limits are best
                        effort.
                      </p>
                    </div>
                    <p className="mt-4">Continue to link by phone number or QR code.</p>
                    <button
                      className="pair-action"
                      disabled={busy}
                      onClick={() => act('start', { spareAccount: true })}
                    >
                      <Smartphone size={20} />
                      Link spare account
                    </button>
                  </>
                ) : state === 'scan' ? (
                  <>
                    {sharing ? (
                      <>
                        <div className="qr">
                          {qr ? (
                            <img alt="Scan from the spare WhatsApp account" src={qr} />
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
                        ? 'Check the spare phone for a confirmation request.'
                        : 'Checking gateway connection…'}
                  </p>
                )}
              </>
            )}
            <div className="pair-footer">
              <button className="pair-secondary" disabled={busy} onClick={() => act('signout', {})}>
                <LogOut size={16} />
                Sign out
              </button>
              {state && state !== 'unlinked' && state !== 'stopped' && (
                <button className="pair-secondary" onClick={() => confirmUnlink(true)}>
                  Unlink device
                </button>
              )}
            </div>
          </>
        )}
        {warning && <p role="alert">{warning}</p>}
        {owner && !sharing && !confirm && <InstallButton compact />}
        <div className="pair-local">
          <LockKeyhole size={14} />
          Local access only
        </div>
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
