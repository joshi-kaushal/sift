import { test, expect } from '@playwright/test'
import { build, preview } from 'vite'

test('public homepage works on mobile and desktop with no private inbox access', async ({
  browser,
}) => {
  await build({ root: 'site', logLevel: 'error' })
  const site = await preview({
    root: 'site',
    logLevel: 'error',
    preview: { host: '127.0.0.1', port: 0 },
  })
  try {
    const address = site.httpServer.address()
    if (!address || typeof address === 'string') throw new Error('Missing preview port')
    const origin = 'http://127.0.0.1:' + address.port
    for (const width of [390, 1366]) {
      const page = await browser.newPage({
        viewport: { width, height: 840 },
        reducedMotion: 'reduce',
      })
      const unexpected: string[] = []
      await page.route('**/*', (route) => {
        const { origin: target, pathname } = new URL(route.request().url())
        if (target !== origin || pathname.startsWith('/api/')) {
          unexpected.push(pathname)
          return route.abort()
        }
        return route.continue()
      })
      await page.goto(origin)
      const phone = page.locator('#preview')
      await expect(phone.getByRole('button', { name: /Personal/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await expect(phone.locator('.person').first()).toContainText('Maya')
      await phone.getByRole('button', { name: /Groups/ }).click()
      await expect(phone.locator('.person')).toHaveCount(3)
      await phone.locator('input').fill('trail')
      await expect(phone.locator('.person')).toHaveCount(1)
      await phone.getByRole('button', { name: 'Use light theme' }).click()
      await expect(phone.locator('.light')).toBeVisible()
      await page.locator('#tour').click()
      const demo = page.getByRole('dialog')
      await demo.getByRole('button', { name: /Maya Chen/ }).click()
      await demo.getByRole('button', { name: /Try reply/ }).click()
      await expect(demo.locator('.mine')).toContainText('See you there!')
      await page.keyboard.press('Escape')
      await expect(demo).toHaveCount(0)
      await page.locator('header .pill').click()
      await expect(page.locator('#read-rules')).toContainText('Settings → Privacy')
      await page.locator('#read-rules a').click()
      await expect(page.locator('#counts')).toHaveAttribute('open', '')
      await page.locator('footer a[href="#project"]').click()
      await expect(page.locator('#project p')).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      expect(
        await page.evaluate(() => [...document.images].every((img) => img.naturalWidth > 0)),
      ).toBe(true)
      expect(unexpected).toEqual([])
      await page.close()
    }
  } finally {
    await site.close()
  }
})
