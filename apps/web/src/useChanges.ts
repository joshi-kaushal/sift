import { useEffect, useState } from 'react'

// This stream carries refresh hints only. Recheck snapshots after gaps and periodically
// so a dropped event cannot leave the current thread permanently stale.
export function useChanges(groups = false) {
  const [revision, revise] = useState(0)
  const [groupRevision, updateGroup] = useState(0)
  const [online, connect] = useState(navigator.onLine)
  useEffect(() => {
    let stopped = false
    let queued: number | undefined
    let retry: number
    let timeout: number
    let controller: AbortController | undefined
    let groupChanged = false
    function changed() {
      if (queued !== undefined || document.hidden || !navigator.onLine) return
      queued = window.setTimeout(() => {
        queued = undefined
        if (groupChanged) updateGroup((n) => n + 1)
        groupChanged = false
        revise((n) => n + 1)
      }, 300)
    }
    async function listen() {
      const current = new AbortController()
      controller = current
      const arm = () => {
        clearTimeout(timeout)
        timeout = window.setTimeout(() => current.abort(), 35000)
      }
      arm()
      try {
        const res = await fetch('/api/link/changes' + (groups ? '?groups=true' : ''), {
          headers: { 'X-Sift': 'pairing' },
          cache: 'no-store',
          signal: current.signal,
        })
        if (!res.ok || !res.body) throw Error()
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
        let buffer = ''
        while (!stopped) {
          const { done, value } = await reader.read()
          if (done || stopped || current !== controller) break
          arm()
          const lines = (buffer + value).split('\n')
          buffer = lines.pop() ?? ''
          for (const line of lines) {
            if (line === 'ready') {
              groupChanged = true
              changed()
            }
            if (line === 'refresh') changed()
            if (line === 'group') {
              groupChanged = true
              changed()
            }
          }
        }
      } catch {
        /* Reconnect without replaying any sends. */
      } finally {
        if (!stopped && current === controller) {
          clearTimeout(timeout)
          retry = window.setTimeout(listen, 5000)
        }
      }
    }
    function network() {
      connect(navigator.onLine)
      clearTimeout(retry)
      clearTimeout(timeout)
      controller?.abort()
      controller = undefined
      if (navigator.onLine) {
        changed()
        void listen()
      }
    }
    function resume() {
      if (document.hidden) return
      groupChanged = true
      changed()
    }
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', network)
    window.addEventListener('offline', network)
    if (navigator.onLine) void listen()
    const fallback = setInterval(() => {
      groupChanged = true
      changed()
    }, 30000)
    return () => {
      stopped = true
      controller?.abort()
      clearTimeout(queued)
      clearTimeout(timeout)
      clearTimeout(retry)
      clearInterval(fallback)
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('online', network)
      window.removeEventListener('offline', network)
    }
  }, [groups])
  return { revision, groupRevision, online }
}
