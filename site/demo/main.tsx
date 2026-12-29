import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, RotateCcw, Info } from 'lucide-react'
import { initializeInstall, InstallButton } from '../../apps/web/src/Install'
import { App } from '../../apps/web/src/App'
import { Demo } from '../../apps/web/src/demo'
import { Modal } from '../../apps/web/src/ui'
import { initializeTheme } from '../../apps/web/src/themes'
import { createInbox } from './inbox'
import './demo.css'

function Playground() {
  const [inbox, change] = useState(createInbox)
  const [panel, show] = useState<'about' | 'reset'>()
  const close = () => show(undefined)
  const [version, bump] = useState(0)
  function reset() {
    close()
    inbox.dispose()
    history.replaceState(null, '', '/demo/')
    change(createInbox())
    bump((v) => v + 1)
  }
  return (
    <Demo.Provider value={inbox}>
      <div className="demo-bar">
        <a href="/">
          <ArrowLeft size={16} /> Exit
        </a>
        <button onClick={() => show('about')} aria-label="About this demo">
          <Info size={16} /> <b>Demo</b> <span>· Scripted replies</span> · This tab only
        </button>
        <div className="demo-controls">
          <InstallButton compact demo />
          <button onClick={() => show('reset')}>
            <RotateCcw size={15} /> Reset
          </button>
        </div>
      </div>
      <App key={version} />
      {panel && (
        <Modal onClose={close} title={panel === 'about' ? 'About this demo' : 'Reset demo?'}>
          {panel === 'about' ? (
            <>
              <strong>Make messaging boring again!</strong>
              <p>
                Ask about the last deploy, jump from a quoted reply to older history, flip through
                the photo grid, start a new chat or forward to up to five chats. Right-click or hold
                a chat to organize it.
              </p>
              <p>
                Conversations are fictional and replies are scripted. Sift never uploads, analyzes
                or transcribes your files.
              </p>
              <p>
                Send up to 50 messages, including voice notes of up to 30 seconds each. Attach files
                up to 5 MiB each, with 25 MiB total for files and recordings. Reset or reload to
                clear this tab’s conversations. Your theme can stay saved on this device.
              </p>
              <p>
                Sift is open source.{' '}
                <a
                  href="https://github.com/joshi-kaushal/sift"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  View the code on GitHub ↗
                </a>
              </p>
            </>
          ) : (
            <>
              <p>
                This clears your messages, drafts, reactions, files and voice notes in this tab.
              </p>
              <div className="demo-actions">
                <button onClick={close}>Cancel</button>
                <button className="attach-send" onClick={reset}>
                  Reset demo
                </button>
              </div>
            </>
          )}
        </Modal>
      )}
    </Demo.Provider>
  )
}
initializeTheme()
initializeInstall(false)
const root = createRoot(document.getElementById('root')!)
root.render(<Playground />)
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload()
})
