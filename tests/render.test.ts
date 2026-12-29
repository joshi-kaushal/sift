import { expect, it } from 'vitest'
import { renderOrigin } from '../apps/api/src/render.js'

it('accepts one Render HTTPS URL and private gateway host, allowing an explicit origin override', () => {
  const env = {
    RENDER: 'true',
    SIFT_CONTAINER: 'true',
    SIFT_LINK: 'true',
    SIFT_GATEWAY_NETWORK: 'render',
    SIFT_GATEWAY_HOST: 'sift-gateway-ab1c',
    SIFT_GATEWAY_KEY: 'a'.repeat(64),
  }
  const generated = { ...env, RENDER_EXTERNAL_URL: 'https://sift-test.onrender.com' }
  expect(renderOrigin(generated)).toBe('https://sift-test.onrender.com')
  expect(renderOrigin({ ...generated, SIFT_PUBLIC_ORIGIN: 'https://sift.example.org' })).toBe(
    'https://sift.example.org',
  )
  expect(renderOrigin({})).toBeUndefined()
  for (const url of [
    undefined,
    'http://sift-test.onrender.com',
    'https://onrender.com',
    'https://sift.onrender.com.invalid',
    'https://sift.onrender.com/path',
  ]) {
    expect(() => renderOrigin({ ...env, RENDER_EXTERNAL_URL: url })).toThrow('HTTPS URL')
  }
  for (const host of [undefined, 'sift-gateway:3000', 'evil.example.org', 'a/b', '']) {
    expect(() => renderOrigin({ ...generated, SIFT_GATEWAY_HOST: host })).toThrow('private gateway')
  }
  for (const key of ['SIFT_LINK', 'SIFT_CONTAINER', 'SIFT_GATEWAY_KEY', 'SIFT_GATEWAY_NETWORK']) {
    expect(() => renderOrigin({ ...generated, [key]: undefined })).toThrow()
  }
})
