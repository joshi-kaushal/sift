import { test, expect } from '@playwright/test'

test('public sign-in asks for both factors and never offers first-time setup', async ({ page }) => {
  await page.context().route('http://127.0.0.1:3199/', async (route) => {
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

for (const width of [390, 1366]) {
  test(
    'trust is optional, reopens Personal and can revoke another browser at ' + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 760 })
      await page.context().route('http://127.0.0.1:3199/', async (route) => {
        const response = await route.fetch()
        await route.fulfill({
          response,
          body: (await response.text()).replace('<html ', '<html data-pairing="true" '),
        })
      })
      let signedIn = false
      const other = { id: crypto.randomUUID(), expiresAt: Date.now() + 86400000, current: false }
      const here = { id: crypto.randomUUID(), expiresAt: Date.now() + 172800000, current: true }
      let revoked = 0
      let logins = 0
      await page.route('**/api/link/**', async (route) => {
        const req = route.request()
        const path = new URL(req.url()).pathname.slice('/api/link/'.length)
        if (path === 'login') {
          logins++
          signedIn = req.postDataJSON().trust === true
          return route.fulfill({ status: signedIn ? 200 : 401, json: {} })
        }
        if (path === 'signout') {
          signedIn = false
          return route.fulfill({ json: {} })
        }
        if (path === 'browsers/revoke') {
          expect(req.postDataJSON()).toEqual({ id: other.id })
          revoked++
          return route.fulfill({ json: [here] })
        }
        const data: Record<string, unknown> = {
          owner: { setup: false, signedIn, totp: true, trusted: signedIn || undefined },
          session: { state: 'connected' },
          browsers: [other, here],
          personal: { chats: [], next: null },
        }
        return data[path] ? route.fulfill({ json: data[path] }) : route.abort()
      })
      await page.goto('/')
      const trust = page.getByRole('checkbox', { name: /Trust this browser for 90 days/ })
      await expect(trust).not.toBeChecked()
      await trust.check()
      await page.getByLabel('Sift passphrase').fill('fictional local passphrase')
      await page.getByLabel('Authenticator code').fill('012345')
      await expect(page.getByText(/Read receipts start on/)).toBeVisible()
      await page.getByText('Open personal chats').click()
      const manage = page.getByLabel('Manage device')
      await expect(manage).toBeVisible()
      await page.reload()
      await expect(manage).toBeVisible()
      await expect(page.locator('.thread')).toHaveCount(0)
      await manage.click()
      await page.getByRole('button', { name: 'Trusted browsers' }).click()
      const modal = page.getByRole('dialog')
      await expect(modal.getByText('This browser', { exact: true })).toBeVisible()
      await modal.getByText('Revoke access').click()
      expect(revoked).toBe(0)
      await modal.getByText('Confirm sign out').click()
      await expect(modal.getByText('Other browser')).toHaveCount(0)
      expect(revoked).toBe(1)
      expect(await modal.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'Sign out', exact: true }).click()
      await expect(trust).not.toBeChecked()
      expect(logins).toBe(1)
    },
  )
}
