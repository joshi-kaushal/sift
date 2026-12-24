import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, RotateCcw, Info } from 'lucide-react'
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
        <button onClick={() => show('reset')}>
          <RotateCcw size={15} /> Reset
        </button>
      </div>
      <App key={version} />
      {panel && (
        <Modal onClose={close} title={panel === 'about' ? 'About this demo' : 'Reset demo?'}>
          {panel === 'about' ? (
            <>
              <p>
                Try asking Maya for a blue print, finding a message or recording a voice note. Tap
                the microphone in an empty composer to start.
              </p>
              <p>
                These contacts are fictional. Replies follow a script. Sift never uploads or
                transcribes your recordings.
              </p>
              <p>
                Send up to 50 messages, including voice notes of up to 30 seconds each. Reset or
                reload to clear this tab’s conversations. Your theme can stay saved on this device.
              </p>
            </>
          ) : (
            <>
              <p>This clears your messages, drafts, reactions and voice notes in this tab.</p>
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
const root = createRoot(document.getElementById('root')!)
root.render(<Playground />)
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload()
})
