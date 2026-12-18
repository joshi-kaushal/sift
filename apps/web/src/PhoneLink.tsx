import { useEffect, useRef, useState, type FormEvent } from 'react'
import { QrCode, Smartphone } from 'lucide-react'
import { phoneCodeSchema, phoneLinkSchema } from '@sift/shared'
import { linkRequest } from './linkRequest'

export function PhoneLink({ showQR }: { showQR: () => void }) {
  const [result, display] = useState<{ code: string; until: number }>()
  const [masked, mask] = useState(false)
  const [warning, warn] = useState('')
  const request = useRef<AbortController | undefined>(undefined)
  const [busy, wait] = useState(false)

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (!result) return
    const expire = () => {
      display(undefined)
      warn('Sift cleared the code. If you still need to link, request another one.')
    }
    function visibility() {
      if (document.hidden) mask(true)
      else if (result && Date.now() >= result.until) expire()
    }
    const timeout = window.setTimeout(expire, Math.max(0, result.until - Date.now()))
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.clearTimeout(timeout)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [result])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (request.current) return
    const form = event.currentTarget
    const phone = String(new FormData(form).get('phone') ?? '')
    const input = phoneLinkSchema.safeParse({
      phoneNumber: phone.replace(/[\s()-]/g, '').replace(/^\+/, ''),
      spareAccount: true,
    })
    if (!input.success) {
      warn('Enter the full number with country code, using 7 to 15 digits.')
      return
    }
    const controller = new AbortController()
    request.current = controller
    wait(true)
    warn('')
    try {
      const response = await linkRequest('phone-code', input.data, controller.signal)
      const { code } = phoneCodeSchema.parse(await response.json())
      if (controller.signal.aborted) return
      form.reset()
      mask(document.hidden)
      display({ code, until: Date.now() + 90_000 })
    } catch (error) {
      if (!controller.signal.aborted)
        warn(
          error === 429
            ? 'Please wait between requests. Sift allows one per minute and three in 15 minutes.'
            : error === 409
              ? 'The device is no longer waiting for a code. Check the connection status.'
              : 'Couldn’t get a code. Check the spare number and WhatsApp before trying again.',
        )
    } finally {
      request.current = undefined
      wait(false)
    }
  }
  if (result)
    return (
      <section className="mt-5">
        <h2 className="font-semibold">Enter this code in WhatsApp</h2>
        {masked ? (
          <button className="pair-action mb-4" onClick={() => mask(false)}>
            Show code again
          </button>
        ) : (
          <div className="phone-code" dir="ltr" translate="no">
            {result.code.slice(0, 4)}-{result.code.slice(4)}
          </div>
        )}
        <p>
          Open <strong>Linked devices → Link a device → Link with phone number instead</strong> on
          your spare account. Check the device details before you enter the code.
        </p>
        <p className="mt-3">Keep the code private. Sift clears it after 90 seconds.</p>
        <button className="pair-secondary mt-2" onClick={() => display(undefined)}>
          Clear code
        </button>
      </section>
    )
  return (
    <form onSubmit={submit} autoComplete="off">
      <label>
        Spare WhatsApp number
        <input
          type="tel"
          dir="ltr"
          required
          name="phone"
          maxLength={32}
          placeholder="Include country code"
          readOnly={busy}
          autoComplete="off"
        />
      </label>
      <p>Enter the code in WhatsApp on your phone. No QR scan or SMS needed.</p>
      {warning && (
        <p role="alert" className="mt-3">
          {warning}
        </p>
      )}
      <button type="submit" className="pair-action" disabled={busy}>
        <Smartphone size={19} /> {busy ? 'Requesting code…' : 'Get pairing code'}
      </button>
      <button
        type="button"
        className="pair-secondary mx-auto mt-2"
        disabled={busy}
        onClick={showQR}
      >
        <QrCode size={17} /> Use QR code instead
      </button>
    </form>
  )
}
