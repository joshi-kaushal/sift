import { Check, CheckCheck, Monitor, Moon, RotateCcw, Sun } from 'lucide-react'
import { changeAppearance, colors, defaults, palettes, useAppearance } from './themes'

const modes = [
  ['Light', Sun],
  ['Dark', Moon],
  ['System', Monitor],
] as const

export function Appearance() {
  const { mode, palette, amoled, dark, temporary } = useAppearance()
  return (
    <div className="appearance">
      <div className="sample-chat" aria-label="Chat preview" role="img">
        <div>
          Walk by the lake? <small>5:20</small>
        </div>
        <div>
          See you at six!{' '}
          <small>
            5:21 <CheckCheck size={14} />
          </small>
        </div>
      </div>
      <fieldset>
        <legend>Display mode</legend>
        <div className="mode-options">
          {modes.map(([name, Icon]) => (
            <button
              key={name}
              aria-pressed={mode === name}
              onClick={() => changeAppearance({ mode: name })}
            >
              <Icon size={16} />
              {name}
            </button>
          ))}
        </div>
      </fieldset>
      <button
        className="read-switch black-switch"
        role="switch"
        disabled={!dark}
        aria-checked={dark && amoled}
        aria-label="True black"
        aria-describedby="black-description"
        onClick={() => changeAppearance({ amoled: !amoled })}
      >
        <div>
          True black
          <small id="black-description">
            {dark ? 'Pure black chat and sidebar backgrounds' : 'Available in dark mode'}
          </small>
        </div>
        <span aria-hidden="true" />
      </button>
      <fieldset>
        <legend>Theme</legend>
        <div className="palette-grid">
          {palettes.map((p) => {
            const sample = colors(p, dark, amoled)
            const selected = p.name === palette
            return (
              <button
                key={p.name}
                aria-pressed={selected}
                onClick={() => changeAppearance({ palette: p.name })}
              >
                <span
                  aria-hidden="true"
                  className="palette-sample"
                  style={{ background: sample.bg }}
                >
                  <i style={{ background: sample.bubble }} />
                  <i style={{ background: sample.out }} />
                  <b style={{ background: sample.accent }} />
                </span>
                <span className="palette-name">
                  {p.name}
                  {selected && <Check size={14} strokeWidth={3} />}
                </span>
              </button>
            )
          })}
        </div>
      </fieldset>
      <p role="status">
        {temporary
          ? 'Your browser blocked saving. Changes last until you reload.'
          : 'Appearance is saved in this browser.'}
      </p>
      <button className="appearance-reset" onClick={() => changeAppearance(defaults)}>
        <RotateCcw size={15} />
        Reset to defaults
      </button>
    </div>
  )
}
