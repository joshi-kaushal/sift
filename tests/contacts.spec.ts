import { test, expect } from '@playwright/test'

for (const width of [390, 1366]) {
  test(
    'search saved contacts, reuse a chat and start one without history at ' + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 780 })
      await page.route('http://127.0.0.1:3199/', async (route) => {
        const response = await route.fetch()
        await route.fulfill({
          response,
          body: (await response.text()).replace('<html ', '<html data-pairing="true" '),
        })
      })
      const existing = {
        id: '101@lid',
        kind: 'personal',
        name: 'Taylor North',
        avatar: null,
        last: null,
      }
      const taylor = { id: '12025550101@c.us', phone: '+12025550101', name: 'Taylor North' }
      const sam = { id: '12025550123@c.us', phone: '+12025550123', name: 'Sam Rivera' }
      const first = {
        chatId: existing.id,
        id: 'false_101@lid_X',
        from: 'them',
        type: 'text',
        text: 'Earlier message',
        at: 1000,
      }
      let loads = 0
      const sends: string[] = []
      await page.route('**/api/**', async (route) => {
        const request = route.request()
        const url = new URL(request.url())
        const path = url.pathname.split('/').at(-1)!
        if (path === 'contacts') {
          if (++loads === 1) return route.fulfill({ status: 502 })
          const offset = Number(url.searchParams.get('offset'))
          expect([...url.searchParams.keys()]).toEqual(['offset'])
          const last = offset === 2200
          return route.fulfill({
            json: { contacts: last ? [sam] : [taylor], next: last ? null : offset + 200 },
          })
        }
        if (path === 'contact') {
          return route.fulfill({
            json: { id: request.postDataJSON().id === taylor.id ? existing.id : sam.id },
          })
        }
        if (path === 'history') {
          const match = request.postDataJSON().chatId === existing.id
          return route.fulfill({
            json: { messages: match ? [first] : [], next: null, earlierUnavailable: true },
          })
        }
        if (path === 'text') {
          const input = request.postDataJSON()
          sends.push(input.chatId)
          return route.fulfill({
            json: { ...input, from: 'me', type: 'text', id: 'true_12025550123@c.us_Y', at: 2000 },
          })
        }
        const data: Record<string, unknown> = {
          owner: { signedIn: true, setup: false },
          session: { state: 'connected' },
          personal: { chats: [existing], next: null },
        }
        if (!data[path]) return route.abort()
        return route.fulfill({ json: data[path] })
      })
      await page.goto('/')
      await page.getByText('Open personal chats').click()
      await expect(page.locator('.chat-row')).toHaveCount(1)
      expect(loads).toBe(0)
      const newChat = page.getByRole('button', { name: 'New chat' })
      if (width > 760) await page.keyboard.press('Control+Shift+k')
      else await newChat.click()
      const modal = page.getByRole('dialog')
      await modal.getByRole('button', { name: 'Retry' }).click()
      const search = modal.getByRole('textbox')
      await expect(modal.getByText(sam.name)).toBeVisible()
      await search.fill('no match')
      await expect(modal.getByText('No matching contacts')).toBeVisible()
      await search.fill('NORTH')
      await modal.getByRole('button', { name: /Taylor North/ }).click()
      await expect(page.locator('.bubble')).toContainText('Earlier message')
      await expect(page.locator('.sidebar .chat-row')).toHaveCount(1)
      const back = page.getByLabel('Back to chats')
      if (width < 760) await back.click()
      await newChat.click()
      await expect(search).toBeFocused()
      await search.fill('+1 (202) 555-0123')
      await expect(modal.getByText(taylor.name)).toHaveCount(0)
      await modal.getByRole('button', { name: /Sam Rivera/ }).click()
      await expect(
        page.getByText('No messages synced. Write the first message below.'),
      ).toBeVisible()
      expect(sends).toEqual([])
      await expect(page.locator('.sidebar .chat-row')).toHaveCount(1)
      const composer = page.getByRole('textbox', { name: 'Message', exact: true })
      if (width > 760) await expect(composer).toBeFocused()
      else await expect(composer).not.toBeFocused()
      await composer.fill('Hello there')
      await page.getByRole('button', { name: 'Send message' }).click()
      await expect(page.locator('.bubble')).toContainText('Hello there')
      if (width < 760) await back.click()
      await expect(page.locator('.sidebar .chat-row')).toHaveCount(2)
      await expect(page.locator('.sidebar .chat-row').first()).toContainText(sam.name)
      expect(sends).toEqual([sam.id])
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    },
  )
}
