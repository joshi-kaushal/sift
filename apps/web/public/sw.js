/* global self, URL, fetch, Response */
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()))
// Only the launch page gets a fallback. No cache, API interception or background sync.
self.addEventListener('push', (event) => {
  let data
  try {
    data = event.data?.json()
  } catch {
    return
  }
  if (
    !['personal', 'group'].includes(data?.kind) ||
    typeof data.title !== 'string' ||
    typeof data.body !== 'string'
  )
    return
  event.waitUntil(
    self.registration.showNotification(data.title.slice(0, 120) || 'Sift', {
      body: data.body.slice(0, 240),
      icon: '/sift-192.png',
      tag: 'sift-' + data.kind,
      silent: true,
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const existing = windows.find((client) => new URL(client.url).pathname === '/')
      if (existing) await existing.focus()
      else await self.clients.openWindow('/')
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || request.mode !== 'navigate') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || url.pathname !== '/' || url.search) return
  event.respondWith(fetch(request).catch(offline))
})

function offline() {
  return new Response(
    `<!doctype html>
    <html lang="en">
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>Sift · Offline</title>
      <style>
        body { color-scheme: light dark; margin: 0; background: Canvas; color: CanvasText;
          display: grid; min-height: 100dvh; place-items: center; font: 16px/1.5 system-ui; }
        main { max-width: 20rem; padding: 2rem }
        h1 { font-size: 1.5rem }
        a { display: inline-block; padding: .7rem 1rem; border-radius: .8rem;
          background: #b54418; color: white; text-decoration: none; font-weight: 600 }
      </style>
      <main>
        <h1>Can’t reach Sift</h1>
        <p>Check your connection and make sure your Sift server is running.</p>
        <a href="/">Try again</a>
      </main>
    </html>`,
    {
      status: 503,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy':
          "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      },
    },
  )
}
