import { test, expect } from '@playwright/test'
for (const width of [390, 1366]) {
  test('spare-account preview is opt-in and read-only at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.route('http://127.0.0.1:3199/', async (route) => {
      const response = await route.fetch()
      await route.fulfill({
        response,
        body: (await response.text()).replace('<html ', '<html data-pairing="true" '),
      })
    })
    const requests: string[] = []
    const last = {
      id: 'example',
      chatId: '999@lid',
      from: 'them',
      at: 1700000000000,
      type: 'text',
      text: 'Test preview',
    }
    await page.route('**/api/**', async (route) => {
      const path = new URL(route.request().url()).pathname
      requests.push(route.request().method() + ' ' + path)
      const response: Record<string, unknown> = {
        '/api/link/owner': { setup: false, signedIn: true },
        '/api/link/session': { state: 'connected' },
        '/api/link/personal': {
          chats: [
            {
              id: last.chatId,
              name: 'Test Reader',
              avatar: null,
              kind: 'personal',
              last,
              unread: 2,
            },
          ],
          next: null,
        },
        '/api/link/history': { messages: [last], next: null, earlierUnavailable: true },
      }
      if (!response[path]) return route.abort()
      return route.fulfill({ json: response[path] })
    })
    await page.goto('/')
    const open = page.getByRole('button', { name: 'Open personal chats' })
    await expect(open).toBeVisible()
    expect(requests).not.toContain('GET /api/link/personal')
    await open.click()
    await expect(page.getByText('Test Reader')).toBeVisible()
    expect(requests).not.toContain('POST /api/link/history')
    await page.getByText('Test Reader').click()
    await expect(page.locator('.bubble')).toContainText('Test preview')
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveCount(0)
    await expect(page.getByText('Read only · No read receipts')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    if (width < 760) await page.getByLabel('Back to chats').click()
    await page.getByLabel('Manage device').click()
    await expect(open).toBeVisible()
    await expect(page.getByText('Test Reader')).toHaveCount(0)
    expect(requests.filter((req) => req.startsWith('POST'))).toEqual(['POST /api/link/history'])
  })
}
