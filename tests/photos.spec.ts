import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'

for (const width of [390, 1366]) {
  test(
    'opens a private photo on demand and shows personal reactions at ' + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 780 })
      await page.route('http://127.0.0.1:3199/', async (route) => {
        const response = await route.fetch()
        await route.fulfill({
          response,
          body: (await response.text()).replace('<html ', '<html data-pairing="true" '),
        })
      })
      const chatId = '101@lid'
      const messages = [
        {
          chatId,
          id: 'one',
          at: 1000,
          from: 'me',
          type: 'text',
          text: 'Beautiful day',
          reaction: '❤️',
        },
        {
          chatId,
          id: 'two',
          at: 2000,
          from: 'them',
          type: 'attachment',
          text: 'Photo · A beach walk',
          canViewPhoto: true,
        },
      ]
      const requests: unknown[] = []
      await page.route('**/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname
        if (path.endsWith('/photo')) {
          requests.push(route.request().postDataJSON())
          if (requests.length === 1) return route.fulfill({ status: 404 })
          return route.fulfill({
            path: resolve('apps/web/public/beach.jpg'),
            contentType: 'image/jpeg',
          })
        }
        const data: Record<string, unknown> = {
          '/api/link/owner': { setup: false, signedIn: true },
          '/api/link/session': { state: 'connected' },
          '/api/link/personal': {
            chats: [
              { id: chatId, name: 'Taylor', avatar: null, kind: 'personal', last: messages[1] },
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
      await page.getByText('Taylor').click()
      await expect(page.getByRole('img', { name: 'Taylor reacted ❤️' })).toBeVisible()
      await expect(page.getByText('A beach walk', { exact: true })).toBeVisible()
      expect(requests).toHaveLength(0)
      await page.getByRole('button', { name: 'View photo' }).click()
      await expect(page.getByRole('alert')).toContainText('expired')
      expect(requests).toEqual([{ chatId, messageId: 'two' }])
      await page.getByRole('button', { name: 'Try again' }).click()
      const image = page.getByRole('img', { name: 'Shared photo' })
      await expect
        .poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth))
        .toBeGreaterThan(0)
      const box = await image.boundingBox()
      expect(box!.x).toBeGreaterThan(0)
      expect(box!.x + box!.width).toBeLessThan(width)
      expect(box!.y + box!.height).toBeLessThan(780)
      const url = await image.getAttribute('src')
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      expect(
        await page.evaluate(
          async (src) =>
            fetch(src!).then(
              () => true,
              () => false,
            ),
          url,
        ),
      ).toBe(false)
      expect(requests).toHaveLength(2)
      await page.getByRole('button', { name: 'Read receipts', exact: true }).click()
      await expect(page.getByText(/Your WhatsApp settings stay the same/)).toBeVisible()
    },
  )
}
