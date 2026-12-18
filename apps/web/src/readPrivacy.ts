import { createContext, useCallback, useRef, useState } from 'react'
import { readSettings, type ReadChange, type ReadSettings } from '@sift/shared'
import { linkRequest } from './linkRequest'

export function useReadPrivacy() {
  const [reads, setReads] = useState<ReadSettings>()
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState<ReadChange>()
  const revision = useRef(0)
  // Odd revisions are in flight. Ignore polls started before or during a save.
  const beginPoll = useCallback(() => {
    const version = revision.current
    return (value?: ReadSettings) => {
      if (version === revision.current && version % 2 === 0) setReads(value)
    }
  }, [])
  async function change(input: ReadChange) {
    if (revision.current % 2) return
    revision.current++
    setSaving(true)
    setFailed(undefined)
    try {
      const res = await linkRequest('reads', input)
      setReads(readSettings.parse(await res.json()))
    } catch {
      setReads(undefined)
      setFailed(input)
    } finally {
      revision.current++
      setSaving(false)
    }
  }
  return { reads, saving, failed, change, beginPoll }
}

export const ReadPrivacy = createContext<ReturnType<typeof useReadPrivacy> | null>(null)
