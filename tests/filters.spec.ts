import { test, expect } from '@playwright/test'
for (const width of [390, 1366]) {
  test(
    'Personal starts clean, groups stay read-only, profile images fall back at ' + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      await page.route('http://127.0.0.1:3199/', async (route) => {
        const response = await route.fetch()
        await route.fulfill({
          response,
          body: (await response.text()).replace('<html ', '<html data-pairing="true" '),
        })
      })
      const person = {
        id: '999@lid',
        name: 'Alex Green',
        kind: 'personal',
        avatar: null,
        hasPicture: true,
        last: null,
      }
      const last = {
        id: 'fixture',
        chatId: '123@g.us',
        type: 'text',
        text: 'Reading list',
        from: 'them',
        sender: 'Taylor',
        at: 1700000000000,
      }
      const club = { id: last.chatId, name: 'Book club', kind: 'group', avatar: null, last }
      const scopes: string[] = []
      await page.route('**/api/**', async (route) => {
        const url = new URL(route.request().url())
        const scope = url.searchParams.get('scope')
        if (url.pathname.endsWith('/personal')) scopes.push(scope ?? '')
        if (url.pathname.endsWith('/picture')) return route.fulfill({ status: 404 })
        const data: Record<string, unknown> = {
          '/api/link/owner': { setup: false, signedIn: true },
          '/api/link/session': { state: 'connected' },
          '/api/link/personal': {
            chats: scope === 'Groups' ? [club] : scope === 'All' ? [club, person] : [person],
            next: null,
          },
          '/api/link/history': { messages: [last], earlierUnavailable: true, next: null },
        }
        if (!data[url.pathname]) return route.abort()
        return route.fulfill({ json: data[url.pathname] })
      })
      await page.goto('/')
      await page.getByText('Open personal chats').click()
      await expect(page.getByText('Alex Green')).toBeVisible()
      await expect(page.locator('.chat-row .avatar')).toHaveText('AG')
      expect(scopes).toEqual(['Personal'])
      await expect(page.getByText('Book club')).toHaveCount(0)
      await page.getByRole('button', { name: 'All', exact: true }).click()
      await expect(page.locator('.chat-row')).toHaveCount(2)
      await page.getByRole('button', { name: 'Groups', exact: true }).click()
      await expect(page.getByText('Alex Green')).toHaveCount(0)
      await page.getByText('Book club').click()
      await expect(page.locator('.bubble')).toContainText('Taylor')
      await expect(page.getByText('Enable replies')).toHaveCount(0)
      await expect(page.getByText(/Only one message synced/)).toBeVisible()
      await expect(page.getByText(/Group · Read only/)).toBeVisible()
      if (width < 760) await page.getByLabel('Back to chats').click()
      await page.getByRole('button', { name: 'Personal', exact: true }).click()
      await expect(page.getByText('Alex Green')).toBeVisible()
      await expect(page.getByText('Book club')).toHaveCount(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    },
  )
}
