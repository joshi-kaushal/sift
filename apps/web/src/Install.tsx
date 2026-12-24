import { useEffect, useRef, useState } from 'react'
import { Download, Monitor, Smartphone } from 'lucide-react'
import { Modal } from './ui'

type InstallPrompt = Event & { prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }> }
let pending: InstallPrompt | undefined
let installed = false

export function initializeInstall(registerWorker = true) {
  const display = window.matchMedia('(display-mode: standalone)')
  installed = display.matches || ('standalone' in navigator && navigator.standalone === true)
  window.addEventListener('beforeinstallprompt', (event) => {
    if (!('prompt' in event) || typeof event.prompt !== 'function') return
    event.preventDefault()
    pending = event as InstallPrompt
  })
  window.addEventListener('appinstalled', () => {
    pending = undefined
    installed = true
  })
  if (registerWorker && import.meta.env.PROD && 'serviceWorker' in navigator) {
    // Browser policy can disable workers. Sign-in and messaging still work online.
    void navigator.serviceWorker.register('/sw.js').catch(() => {})
  }
}

export function InstallButton({
  compact = false,
  demo = false,
}: {
  compact?: boolean
  demo?: boolean
}) {
  const label = demo ? 'Install Sift Demo' : 'Install Sift'
  const [hidden, hide] = useState(installed)
  const [guide, showGuide] = useState(false)
  const launcher = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    const done = () => hide(true)
    window.addEventListener('appinstalled', done)
    return () => window.removeEventListener('appinstalled', done)
  }, [])
  useEffect(() => {
    if (!guide) launcher.current?.focus()
  }, [guide])
  async function install() {
    const request = pending
    if (request) {
      pending = undefined
      try {
        await request.prompt()
        return
      } catch {
        // An expired or unavailable prompt falls back to browser instructions.
      }
    }
    showGuide(true)
  }
  if (hidden) return null
  return (
    <>
      <button
        type="button"
        className={compact ? 'pair-secondary install-compact' : 'settings-link'}
        onClick={(event) => {
          launcher.current = event.currentTarget
          void install()
        }}
      >
        <Download size={compact ? 16 : 18} />
        {label}
      </button>
      {guide && (
        <Modal title={label} onClose={() => showGuide(false)}>
          <div className="space-y-5">
            <section>
              <h3 className="flex items-center gap-2">
                <Smartphone size={18} /> iPhone or iPad
              </h3>
              <p>
                In Safari, tap Share, then Add to Home Screen. Turn on Open as Web App if shown and
                tap Add.
              </p>
            </section>
            <section>
              <h3 className="flex items-center gap-2">
                <Smartphone size={18} /> Android
              </h3>
              <p>
                In Chrome’s menu, look for Install app or Add to Home screen, then choose Install.
              </p>
            </section>
            <section>
              <h3 className="flex items-center gap-2">
                <Monitor size={18} /> Computer
              </h3>
              <p>
                In Chrome or Edge, choose the install icon in the address bar if available. On Mac,
                Safari also offers Add to Dock.
              </p>
            </section>
            <p className="rounded-xl bg-[var(--shade)] p-3">
              {demo ? (
                'The demo needs an internet connection to open. Your files and messages stay in memory and clear on reload.'
              ) : (
                <>
                  This device needs access to the Sift server. If WhatsApp is already linked, just
                  sign in to Sift.
                </>
              )}
            </p>
          </div>
        </Modal>
      )}
    </>
  )
}
