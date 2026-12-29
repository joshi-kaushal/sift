import { test, expect } from '@playwright/test'

test('public sign-in asks for both factors and never offers first-time setup', async ({ page }) => {
  await page.route('http://127.0.0.1:3199/', async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      body: (await response.text()).replace('<html ', '<html data-pairing="true" '),
    })
  })
  let attempts = 0
  let gatewayReady = false
  await page.route('**/api/link/**', (route) => {
    const req = route.request()
    if (req.url().endsWith('/owner'))
      return route.fulfill({ json: { setup: false, signedIn: false, totp: true } })
    if (req.url().endsWith('/login')) {
      const fields = req.postDataJSON()
      const valid =
        fields.passphrase === 'fictional local passphrase' &&
        fields.otp === '012345' &&
        !fields.code
      return route.fulfill({ status: ++attempts > 1 && valid ? 200 : 401, json: {} })
    }
    if (!req.url().endsWith('/session')) return route.abort()
    if (!gatewayReady) return route.fulfill({ status: 502 })
    return route.fulfill({ json: { state: 'unlinked' } })
  })
  await page.goto('/')
  await expect(page.getByLabel('Setup code')).toHaveCount(0)
  for (const width of [320, 390, 1366]) {
    await page.setViewportSize({ width, height: 700 })
    await expect(page.getByLabel('Authenticator code')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  const login = page.getByRole('button', { name: 'Sign in' })
  const otp = page.getByLabel('Authenticator code')
  await otp.fill('999999')
  await expect(otp).toHaveValue('999999')
  await otp.clear()
  await page.getByLabel('Sift passphrase').fill('fictional local passphrase')
  await otp.fill('12345')
  await login.click()
  expect(attempts).toBe(0)
  await otp.fill('abcdef')
  await otp.clear()
  await otp.pressSequentially('000000')
  await expect(page.getByRole('alert')).toContainText('fresh authenticator code')
  expect(attempts).toBe(1)
  await expect(otp).toHaveValue('')
  await expect(otp).toBeFocused()
  await otp.fill('012345')
  const status = page.getByRole('status')
  await expect(status).toContainText('Couldn’t reach the WhatsApp gateway')
  for (const width of [320, 1366]) {
    await page.setViewportSize({ width, height: 700 })
    expect(await status.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
  gatewayReady = true
  await expect(page.getByRole('button', { name: 'Link account' })).toBeVisible({ timeout: 8000 })
  await expect(status).toHaveCount(0)
  expect(attempts).toBe(2)
})
