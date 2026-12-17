import { test, expect } from '@playwright/test'
import type { Viewed } from '@sift/shared'
for (const width of [390, 1366]) {
  test('local badges and explicitly enabled focused receipts at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 })
    await page.route('http://127.0.0.1:3199/', async (route) => {
      const response = await route.fetch()
      await route.fulfill({
        response,
        body: (await response.text()).replace('<html ', '<html data-pairing="true" '),
      })
    })
    const chatId = '101@lid'
    const views: Viewed[] = []
    const messages = Array.from({ length: 26 }, (_, i) => ({
      chatId,
      id: 'msg' + i,
      at: 1700000000000 + i * 1000,
      text: 'Fictional message ' + i,
      type: 'text',
      from: i === 24 ? 'me' : 'them',
      receiptEligible: i !== 24,
      newInSift: i === 25,
      delivery: i === 24 ? 'read' : undefined,
    }))
    await page.route('**/api/**', async (route) => {
      const path = new URL(route.request().url()).pathname
      if (path.endsWith('/viewed')) {
        views.push(route.request().postDataJSON())
        return route.fulfill({ json: { remaining: 0 } })
      }
      const data: Record<string, unknown> = {
        '/api/link/owner': { setup: false, signedIn: true },
        '/api/link/session': { state: 'connected' },
        '/api/link/personal': {
          chats: [
            {
              id: chatId,
              name: 'Jordan',
              avatar: null,
              kind: 'personal',
              last: messages.at(-1),
              newInSift: views.length ? undefined : 1,
            },
          ],
          next: null,
        },
        '/api/link/history': { messages, earlierUnavailable: true, next: null },
      }
      if (!data[path]) return route.abort()
      return route.fulfill({ json: data[path] })
    })
    await page.goto('/')
    await page.getByText('Open personal chats').click()
    await expect(page.getByLabel('1 new in Sift')).toBeVisible()
    await expect(page.locator('.filters .tab-count')).toHaveText('1')
    expect(views).toHaveLength(0)
    await page.getByText('Jordan').click()
    const eye = page.getByRole('button', { name: 'Read receipts', exact: true })
    await expect(eye).toHaveAttribute('aria-pressed', 'false')
    await expect(page.getByRole('img', { name: 'Read', exact: true })).toBeVisible()
    await expect.poll(() => views.length).toBe(1)
    expect(views[0]).toEqual({ latest: 'msg25', chatId, ids: ['msg25'], receipts: false })
    await expect(page.getByLabel('1 new in Sift')).toHaveCount(0)
    await expect(page.locator('.filters .tab-count')).toHaveCount(0)
    const log = page.locator('.log')
    await log.evaluate((el) => {
      el.scrollTop = 0
    })
    await eye.click()
    await page.getByRole('button', { name: 'Enable for this chat' }).click()
    await expect(eye).toHaveAttribute('aria-pressed', 'true')
    // Wait past the visibility debounce while the newest message is offscreen.
    await page.waitForTimeout(800)
    expect(views).toHaveLength(1)
    await page.evaluate(() => {
      Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => false })
    })
    await log.evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
    await page.waitForTimeout(800)
    expect(views).toHaveLength(1)
    await page.evaluate(() => {
      Reflect.deleteProperty(document, 'hasFocus')
      window.dispatchEvent(new Event('focus'))
    })
    await page.getByLabel('Search loaded messages').click()
    await log.evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
    await page.waitForTimeout(800)
    expect(views).toHaveLength(1)
    await page.getByLabel('Search loaded messages').click()
    await expect.poll(() => views.length).toBe(2)
    expect(views[1].receipts).toBe(true)
    expect(views[1].ids).toContain('msg25')
    expect(views[1].ids).not.toContain('msg24')
    expect(views[1].ids).not.toContain('msg0')
    await eye.click()
    await expect(eye).toHaveAttribute('aria-pressed', 'false')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  })
}
