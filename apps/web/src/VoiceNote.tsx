import { Demo } from './demo'
import { useContext, useEffect, useEffectEvent, useRef, useState } from 'react'
import { ArrowUp, Mic, Square } from 'lucide-react'
import { voiceFormats, voiceLimit } from '@sift/shared'
import { Modal } from './ui'

const release = (stream?: MediaStream) => stream?.getTracks().forEach((track) => track.stop())

function useRecording(maxSeconds: number, close: () => void) {
  const discard = useEffectEvent(close)
  const stopCapture = useRef<() => void>(() => {})
  const [seconds, setSeconds] = useState(0)
  const [recording, setRecording] = useState(false)
  const [clip, setClip] = useState<{ file: File; url: string }>()
  const [error, setError] = useState('')
  useEffect(() => {
    let closed = false
    let url = ''
    let stream: MediaStream | undefined
    let recorder: MediaRecorder | undefined
    let timer: number | undefined
    function stop() {
      window.clearInterval(timer)
      if (recorder?.state === 'recording') recorder.stop()
      release(stream)
    }
    function onVisibility() {
      if (document.hidden) {
        stop()
        discard()
      }
    }
    async function start() {
      if (closed) return
      const format =
        typeof MediaRecorder !== 'undefined' &&
        voiceFormats.find((f) => MediaRecorder.isTypeSupported(f.recorder))
      if (!format || !navigator.mediaDevices?.getUserMedia) {
        setError('Recording is unavailable here. Try a supported browser on localhost or HTTPS.')
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        if (closed || document.hidden) {
          release(stream)
          if (!closed) setError('Recording cancelled when you left Sift.')
          return
        }
        const device = new MediaRecorder(stream, {
          mimeType: format.recorder,
          audioBitsPerSecond: 64000,
        })
        recorder = device
        stopCapture.current = stop
        const chunks: Blob[] = []
        let size = 0
        let failed = false
        device.ondataavailable = ({ data }) => {
          if (closed || failed) return
          size += data.size
          if (size > voiceLimit) {
            failed = true
            setError('This recording is too large. Try a shorter note.')
            stop()
          } else chunks.push(data)
        }
        device.onerror = () => {
          failed = true
          stop()
          if (!closed) setError('Recording interrupted. Check your microphone and try again.')
        }
        device.onstop = () => {
          stop()
          if (closed || failed) return
          setRecording(false)
          if (!size) {
            setError('No audio captured. Try recording again.')
            return
          }
          const file = new File(chunks, format.name, { type: format.mime })
          url = URL.createObjectURL(file)
          setClip({ file, url })
        }
        device.start(1000)
        setRecording(true)
        const startTime = performance.now()
        timer = window.setInterval(() => {
          const elapsed = Math.floor((performance.now() - startTime) / 1000)
          setSeconds(elapsed)
          if (elapsed >= maxSeconds) stop()
        }, 250)
      } catch (cause) {
        stop()
        if (!closed)
          setError(
            cause instanceof DOMException && cause.name === 'NotAllowedError'
              ? 'Microphone access was denied. Allow it in your browser settings to record a note.'
              : 'Couldn’t start recording. Check your microphone and try again.',
          )
      }
    }
    // A discarded Strict Mode mount must not request a second stream.
    queueMicrotask(() => void start())
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', stop)
    return () => {
      closed = true
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', stop)
      stop()
      if (url) URL.revokeObjectURL(url)
    }
  }, [maxSeconds])
  return {
    recording,
    seconds,
    clip,
    error,
    stop: () => stopCapture.current(),
  }
}

export function VoiceNote({
  name,
  quoted,
  disabled,
  close,
  send,
}: {
  name: string
  quoted: boolean
  disabled: boolean
  close: () => void
  send: (file: File) => void
}) {
  const demo = useContext(Demo)
  const { recording, seconds, clip, error, stop } = useRecording(demo ? 30 : 300, close)
  const [broken, fail] = useState(false)
  const limitError = clip && demo?.checkFile(clip.file.size)
  const time = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
  return (
    <Modal title="Voice note" onClose={close}>
      <div className="mb-4 truncate text-sm text-[var(--quiet)]">
        {quoted ? 'Reply to ' : 'To '}
        <bdi>{name}</bdi>
      </div>
      {limitError || error || broken ? (
        <p role="alert">
          {limitError || error || 'Couldn’t play this recording. Discard it and try again.'}
        </p>
      ) : clip ? (
        <>
          <audio
            className="w-full"
            aria-label="Voice note preview"
            controls
            src={clip.url}
            onError={() => fail(true)}
          />
          <p>
            {disabled
              ? 'Sending is unavailable right now.'
              : demo
                ? 'This note stays in this tab. Scripted replies never use the audio.'
                : 'Only you can hear this until you send it.'}
          </p>
        </>
      ) : recording ? (
        <div className="rounded-2xl bg-[var(--shade)] py-5 text-center">
          <div className="flex items-center justify-center gap-2 font-semibold">
            <Mic size={18} className="text-[var(--action)]" /> Recording
          </div>
          <div className="mt-1 text-3xl tabular-nums font-medium">{time}</div>
          <p>Stop to preview · {demo ? '30 second' : '5 minute'} limit</p>
        </div>
      ) : (
        <p role="status">Waiting for microphone access…</p>
      )}
      {!error &&
        !broken &&
        (recording || clip) &&
        (demo ? (
          recording && <p>Switching tabs stops recording.</p>
        ) : (
          <p>Switching tabs discards this note.</p>
        ))}
      <div className="mt-5 flex items-center justify-end gap-3">
        <button className="px-3 py-2" onClick={close}>
          {recording || clip ? 'Discard' : 'Cancel'}
        </button>
        {!limitError &&
          !error &&
          !broken &&
          (clip ? (
            <button className="attach-send" disabled={disabled} onClick={() => send(clip.file)}>
              Send <ArrowUp size={18} aria-hidden="true" />
            </button>
          ) : (
            recording && (
              <button className="attach-send" onClick={stop}>
                <Square size={14} fill="currentColor" aria-hidden="true" /> Stop
              </button>
            )
          ))}
      </div>
    </Modal>
  )
}
