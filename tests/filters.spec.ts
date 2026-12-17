import { test, expect } from '@playwright/test'
for (const width of [390, 1366]) {
  test(
    'Personal starts clean, group quotes send once and profile images fall back at ' + width,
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
        id: 'false_123@g.us_FIRST_555@lid',
        canQuote: true,
        chatId: '123@g.us',
        type: 'text',
        text: 'Reading list',
        from: 'them',
        sender: 'Taylor',
        newInSift: true,
        at: 1700000000000,
      }
      const club = {
        id: last.chatId,
        name: 'Book club',
        kind: 'group',
        avatar: null,
        last,
        newInSift: 1 as number | undefined,
      }
      const counts = { personal: 2, group: 1 }
      const messages: Record<string, unknown>[] = [last]
      const sends: unknown[] = []
      const scopes: string[] = []
      await page.route('**/api/**', async (route) => {
        const url = new URL(route.request().url())
        const scope = url.searchParams.get('scope')
        if (url.pathname.endsWith('/personal')) scopes.push(scope ?? '')
        if (url.pathname.endsWith('/picture')) return route.fulfill({ status: 404 })
        if (url.pathname.endsWith('/text')) {
          const input = route.request().postDataJSON()
          sends.push(input)
          const echo = {
            chatId: club.id,
            type: 'text',
            text: input.text,
            from: 'me',
            id: 'true_123@g.us_NEXT_100@c.us',
            at: last.at + 1000,
            canQuote: true,
            delivery: 'sent',
            operationId: input.operationId,
          }
          messages.push({ ...echo, quote: { from: 'them', sender: 'Taylor', text: last.text } })
          return route.fulfill({ json: echo })
        }
        if (url.pathname.endsWith('/viewed')) {
          expect(route.request().postDataJSON()).toEqual({
            chatId: last.chatId,
            latest: last.id,
            ids: [last.id],
            receipts: false,
          })
          counts.group = 0
          club.newInSift = undefined
          last.newInSift = false
          return route.fulfill({ json: { remaining: 0, counts } })
        }
        const data: Record<string, unknown> = {
          '/api/link/owner': { setup: false, signedIn: true },
          '/api/link/session': { state: 'connected' },
          '/api/link/personal': {
            counts,
            chats: scope === 'Groups' ? [club] : scope === 'All' ? [club, person] : [person],
            next: null,
          },
          '/api/link/history': { messages, earlierUnavailable: true, next: null },
        }
        if (!data[url.pathname]) return route.abort()
        return route.fulfill({ json: data[url.pathname] })
      })
      await page.goto('/')
      await page.getByText('Open personal chats').click()
      await expect(page.getByText('Alex Green')).toBeVisible()
      await expect(page.locator('.chat-row .avatar')).toHaveText('AG')
      expect(scopes).toEqual(['Personal'])
      const groups = page.getByRole('button', { name: 'Groups', exact: true })
      const personal = page.getByRole('button', { name: 'Personal', exact: true })
      await expect(groups.locator('.tab-count')).toHaveText('1')
      await expect(personal.locator('.tab-count')).toHaveText('2')
      await page.getByLabel('Search loaded chats').fill('Other')
      await expect(personal.locator('.tab-count')).toHaveText('2')
      await page.getByLabel('Clear search').click()
      await expect(page.getByText('Book club')).toHaveCount(0)
      await page.getByRole('button', { name: 'All', exact: true }).click()
      await expect(page.locator('.chat-row')).toHaveCount(2)
      await page.getByRole('button', { name: 'Groups', exact: true }).click()
      await expect(page.getByText('Alex Green')).toHaveCount(0)
      await page.getByText('Book club').click()
      await expect(page.locator('.bubble')).toContainText('Taylor')
      await expect(page.getByText('Enable replies')).toHaveCount(0)
      await expect(page.getByText(/Only one message synced/)).toBeVisible()
      await expect(page.locator('.composer-area')).toContainText('Group message to Book club')
      for (const label of ['Attach file', 'Record voice note', 'React to message', 'Read receipts'])
        await expect(page.getByRole('button', { name: label, exact: true })).toHaveCount(0)
      await expect.poll(() => counts.group).toBe(0)
      const composer = page.getByPlaceholder('Message the group…')
      const send = page.getByRole('button', { name: 'Send message', exact: true })
      await expect(send).toBeDisabled()
      await page.locator('.row').first().hover()
      await page.getByRole('button', { name: 'Reply to message' }).click()
      await expect(page.locator('.quote-draft')).toContainText('Taylor')
      await composer.fill('Chapter two 📚')
      expect(sends).toEqual([])
      await send.click()
      const own = page.locator('.row.me')
      await expect(own).toHaveCount(1)
      await expect(own.locator('blockquote')).toContainText('Taylor')
      await expect(own).toContainText('Chapter two 📚')
      await expect(composer).toHaveValue('')
      await own.hover()
      await own.getByRole('button', { name: 'Reply to message' }).click()
      await expect(page.locator('.quote-draft')).toContainText('You')
      await page.getByLabel('Cancel reply').click()
      expect(sends).toEqual([
        {
          chatId: club.id,
          text: 'Chapter two 📚',
          replyTo: last.id,
          operationId: expect.any(String),
        },
      ])
      if (width < 760) await page.getByLabel('Back to chats').click()
      await expect(groups.locator('.tab-count')).toHaveCount(0)
      await expect(personal.locator('.tab-count')).toHaveText('2')
      await page.getByRole('button', { name: 'Personal', exact: true }).click()
      await expect(page.getByText('Alex Green')).toBeVisible()
      await expect(page.getByText('Book club')).toHaveCount(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    },
  )
}
