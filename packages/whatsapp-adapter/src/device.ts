import { personalId, phoneCodeSchema, type LinkState } from '@sift/shared'
import { z } from 'zod'

export interface Device {
  status(): Promise<LinkState>
  start(): Promise<void>
  qr(): Promise<Uint8Array | null>
  phoneCode?(phoneNumber: string): Promise<string | null>
  unlink(): Promise<void>
}

const states = {
  STOPPED: 'stopped',
  STARTING: 'starting',
  SCAN_QR_CODE: 'scan',
  WORKING: 'connected',
  FAILED: 'failed',
  PASSKEY_REQUIRED: 'attention',
  PASSKEY_CONFIRMATION_REQUIRED: 'attention',
} as const
const sessions = z
  .array(z.object({ name: z.literal('default'), status: z.enum(statesKeys()), me: z.unknown() }))
  .max(1)
function statesKeys() {
  return Object.keys(states) as (keyof typeof states)[]
}

// All transports carry credentials. Only select a known private service.
export function gatewayAddress() {
  switch (process.env.SIFT_GATEWAY_NETWORK) {
    case undefined:
    case 'compose':
      return 'sift-gateway:3000'
    case 'railway':
      return 'sift-gateway.railway.internal:3000'
    case 'render': {
      const host = process.env.SIFT_GATEWAY_HOST
      if (!host || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(host))
        throw Error('Invalid gateway host')
      return host + ':3000'
    }
    default:
      throw Error('Invalid gateway network')
  }
}

export function gateway(key: string, transport: typeof fetch) {
  if (!key) throw Error('Missing gateway credentials')
  const address = gatewayAddress()
  return async function call(
    path: string,
    body?: object,
    accept = 'application/json',
    method?: 'PUT' | 'DELETE',
  ) {
    const response = await transport('http://' + address + '/api/' + path, {
      method: method ?? (path === 'reaction' ? 'PUT' : body ? 'POST' : 'GET'),
      headers: {
        'X-Api-Key': key,
        Accept: accept,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      redirect: 'error',
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(
        ['sendFile', 'sendImage', 'sendVideo', 'sendVoice'].includes(path) ? 90000 : 10000,
      ),
    })
    if (!response.ok) throw Error('Gateway request failed')
    return response
  }
}

export function createDevice(
  key: string,
  transport: typeof fetch = fetch,
  bindAccount?: (id: string | null, lid?: string) => void,
): Device {
  const call = gateway(key, transport)
  async function status(): Promise<LinkState> {
    const result = await call('sessions?all=true')
    const [session] = sessions.parse(await result.json())
    const state = session ? states[session.status] : 'unlinked'
    if (bindAccount && state === 'connected') {
      const me = z
        .object({ id: personalId, lid: personalId.optional().catch(undefined) })
        .parse(session.me)
      if (me.lid) bindAccount(me.id, me.lid)
      else bindAccount(me.id)
    }
    if (state === 'unlinked' || state === 'scan') bindAccount?.(null)
    return state
  }
  let changing = false
  async function change<T>(action: () => Promise<T>) {
    if (changing) throw Error('Device operation in progress')
    changing = true
    try {
      return await action()
    } finally {
      changing = false
    }
  }
  return {
    status,
    start: () =>
      change(async () => {
        const state = await status()
        if (state === 'unlinked') {
          await call('sessions', {
            name: 'default',
            start: true,
            config: { debug: false, ignore: { status: true, channels: true } },
          })
        } else if (state === 'stopped') await call('sessions/default/start', {})
        else if (state === 'failed') await call('sessions/default/restart', {})
      }),
    phoneCode: (phoneNumber) =>
      change(async () => {
        if ((await status()) !== 'scan') return null
        const response = await call('default/auth/request-code', { phoneNumber })
        return phoneCodeSchema.parse(await response.json()).code
      }),
    async qr() {
      if ((await status()) !== 'scan') return null
      const response = await call('default/auth/qr?format=image', undefined, 'image/png')
      if (response.headers.get('content-type')?.split(';')[0] !== 'image/png')
        throw Error('Invalid QR response')
      const bytes = new Uint8Array(await response.arrayBuffer())
      if (
        bytes.length < 24 ||
        bytes.length > 512 * 1024 ||
        ![137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v)
      )
        throw Error('Invalid QR image')
      return bytes
    },
    unlink: () =>
      change(async () => {
        const state = await status()
        if (state === 'unlinked') return
        if (state !== 'stopped') await call('sessions/default/stop', {})
        await call('sessions/default/logout', {})
      }),
  }
}
