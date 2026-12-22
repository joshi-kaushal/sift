import { expect, it } from 'vitest'
import { railwayOrigin } from '../apps/api/src/railway.js'

it('accepts one generated Railway hostname and lets an explicit origin replace it', () => {
  const env = {
    RAILWAY_SERVICE_ID: 'fixture',
    RAILWAY_VOLUME_MOUNT_PATH: '/sift/state',
    SIFT_CONTAINER: 'true',
    SIFT_LINK: 'true',
    SIFT_GATEWAY_NETWORK: 'railway',
    SIFT_GATEWAY_KEY: 'a'.repeat(64),
  }
  const generated = { ...env, RAILWAY_PUBLIC_DOMAIN: 'sift-test.up.railway.app' }
  expect(railwayOrigin(generated)).toBe('https://sift-test.up.railway.app')
  expect(railwayOrigin({ ...generated, SIFT_PUBLIC_ORIGIN: 'https://sift.example.org' })).toBe(
    'https://sift.example.org',
  )
  expect(railwayOrigin({})).toBeUndefined()
  for (const domain of [
    undefined,
    'up.railway.app',
    '*.up.railway.app',
    'sift.up.railway.app.invalid',
    'sift.up.railway.app/path',
  ]) {
    expect(() => railwayOrigin({ ...env, RAILWAY_PUBLIC_DOMAIN: domain })).toThrow('domain')
  }
  for (const key of [
    'SIFT_LINK',
    'SIFT_CONTAINER',
    'SIFT_GATEWAY_KEY',
    'SIFT_GATEWAY_NETWORK',
    'RAILWAY_VOLUME_MOUNT_PATH',
  ]) {
    expect(() => railwayOrigin({ ...generated, [key]: undefined })).toThrow()
  }
})
