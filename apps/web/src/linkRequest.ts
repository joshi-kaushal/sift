export async function linkRequest(path: string, data?: object) {
  const response = await fetch('/api/link/' + path, {
    method: data ? 'POST' : 'GET',
    headers: { 'X-Sift': 'pairing', ...(data ? { 'Content-Type': 'application/json' } : {}) },
    cache: 'no-store',
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(22000),
  })
  if (!response.ok) throw response.status
  return response
}
