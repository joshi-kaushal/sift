// Use Render's service metadata and Blueprint wiring, never a browser-supplied hostname.
export function renderOrigin(env: NodeJS.ProcessEnv) {
  if (env.RENDER !== 'true' && env.SIFT_GATEWAY_NETWORK !== 'render') return undefined
  if (
    env.SIFT_LINK !== 'true' ||
    env.SIFT_CONTAINER !== 'true' ||
    env.SIFT_GATEWAY_NETWORK !== 'render' ||
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(env.SIFT_GATEWAY_HOST ?? '') ||
    !/^[a-f0-9]{64}$/.test(env.SIFT_GATEWAY_KEY ?? '')
  )
    throw Error('Render requires the linked app and a private gateway')
  // Explicit custom origins still pass through the public owner HTTPS validator.
  if (env.SIFT_PUBLIC_ORIGIN !== undefined) return env.SIFT_PUBLIC_ORIGIN
  const url = env.RENDER_EXTERNAL_URL
  if (!url || !/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.onrender\.com$/.test(url))
    throw Error('Configure a Render HTTPS URL or an explicit public HTTPS origin')
  return url
}
