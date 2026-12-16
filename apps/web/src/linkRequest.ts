export async function linkRequest(path: string, data?: object, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(22000)
  const response = await fetch('/api/link/' + path, {
    method: data ? 'POST' : 'GET',
    headers: { 'X-Sift': 'pairing', ...(data ? { 'Content-Type': 'application/json' } : {}) },
    cache: 'no-store',
    body: data ? JSON.stringify(data) : undefined,
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  if (!response.ok) throw response.status
  return response
}
