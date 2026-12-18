import { expect, test } from '@playwright/test'

for (const width of [390, 1366]) {
  test('phone pairing stays private and QR remains optional at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.clock.install()
    await page.route('http://127.0.0.1:3199/', async (route) => {
      const response = await route.fetch()
      await route.fulfill({
        response,
        body: (await response.text()).replace('<html ', '<html data-pairing="true" '),
      })
    })
    let codes = 0
    let qr = 0
    let connected = false
    let failed = width === 390
    let signedIn = true
    const number = '12025550123'
    const code = 'TEST1234'
    await page.route('**/api/**', (route) => {
      const path = new URL(route.request().url()).pathname
      if (path.endsWith('/owner')) return route.fulfill({ json: { setup: false, signedIn } })
      if (path.endsWith('/session'))
        return route.fulfill({
          json: { state: failed ? 'failed' : connected ? 'connected' : 'scan' },
        })
      if (path.endsWith('/start')) {
        expect(route.request().postDataJSON()).toEqual({ spareAccount: true })
        failed = false
        return route.fulfill({ json: { ok: true } })
      }
      if (path.endsWith('/phone-code')) {
        codes++
        expect(route.request().method()).toBe('POST')
        expect(route.request().postDataJSON()).toEqual({ phoneNumber: number, spareAccount: true })
        return route.fulfill({ json: { code } })
      }
      if (path.endsWith('/qr')) {
        qr++
        return route.fulfill({ contentType: 'image/png', body: Buffer.from('fictional') })
      }
      if (path.endsWith('/signout')) {
        signedIn = false
        return route.fulfill({ json: { ok: true } })
      }
      return route.abort()
    })
    await page.goto('/')
    if (width === 390) await page.getByRole('button', { name: 'Retry connection' }).click()
    const phone = page.getByLabel('Spare WhatsApp number')
    const request = page.getByRole('button', { name: 'Get pairing code' })
    const shown = page.locator('.phone-code')
    await phone.fill('invalid')
    await request.click()
    await expect(page.getByRole('alert')).toContainText('country code')
    expect(codes).toBe(0)
    await phone.fill('+1 (202) 555-0123')
    await request.click()
    await expect(shown).toContainText('TEST')
    await expect(phone).toHaveCount(0)
    expect(qr).toBe(0)
    const hidden = (value: boolean) =>
      page.evaluate((hidden) => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: hidden })
        document.dispatchEvent(new Event('visibilitychange'))
      }, value)
    await hidden(true)
    await expect(shown).toHaveCount(0)
    await hidden(false)
    await page.getByText('Show code again').click()
    await expect(shown).toContainText('1234')
    expect(codes).toBe(1)
    expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toMatch(
      /TEST|12025550123/,
    )
    expect(page.url()).not.toMatch(/TEST|12025550123/)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    if (width === 390) {
      await page.clock.fastForward(91_000)
      await expect(shown).toHaveCount(0)
      await expect(phone).toHaveValue('')
      await page.getByText('Use QR code instead').click()
      await expect.poll(() => qr).toBe(1)
      await page.getByText('Use phone number instead').click()
      await phone.fill(number)
      await request.click()
      await expect(shown).toBeVisible()
      await page.getByText('Sign out').click()
      await expect(page.getByText('Welcome back')).toBeVisible()
    } else {
      connected = true
      await page.clock.fastForward(4_000)
      await expect(page.getByText('Spare account connected')).toBeVisible()
    }
    await expect(shown).toHaveCount(0)
  })
}
