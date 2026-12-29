import { test, expect } from '@playwright/test'
for (const width of [390, 1366]) {
  test(
    'Personal starts clean, group updates preserve mentions and quoted sends at ' + width,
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
        canReact: true,
        memberId: '555@lid',
        groupReactions: [{ actor: '555@lid', emoji: '👍' }],
        chatId: '123@g.us',
        type: 'text',
        text: 'Reading list',
        from: 'them',
        sender: 'Taylor',
        receiptEligible: true,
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
      const info = {
        id: club.id,
        name: club.name,
        description: 'Monthly reading',
        members: [
          { id: '100@c.us', role: 'Owner', me: true },
          { id: '555@lid', role: 'Member', name: 'Taylor', me: false },
        ],
        adminsOnly: false,
        canPost: true,
      }
      const messages: Record<string, unknown>[] = [last]
      const sends: unknown[] = []
      const scopes: string[] = []
      let announce!: () => void
      const changed = new Promise<void>((resolve) => {
        announce = resolve
      })
      await page.route('**/api/**', async (route) => {
        const url = new URL(route.request().url())
        if (url.pathname.endsWith('/changes')) {
          expect(url.searchParams.get('groups')).toBe('true')
          await changed
          return route.fulfill({ contentType: 'text/plain', body: 'group\n' })
        }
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
            mentions: input.mentions,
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
            receipts: true,
          })
          counts.group = 0
          club.newInSift = undefined
          last.newInSift = false
          return route.fulfill({ json: { remaining: 0, counts } })
        }
        const data: Record<string, unknown> = {
          '/api/link/owner': { setup: false, signedIn: true },
          '/api/link/session': { state: 'connected', reads: { personal: false, group: true } },
          '/api/link/group': info,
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
      if (width > 760) await expect(page.getByPlaceholder('Message the group…')).toBeFocused()
      await expect(page.getByRole('button', { name: 'Read receipts' })).toHaveAttribute(
        'title',
        /on ·/,
      )
      for (const label of ['Attach file', 'Record voice note', 'React to message'])
        await expect(page.getByRole('button', { name: label, exact: true })).toHaveCount(1)
      await expect(page.getByLabel('Taylor reacted 👍')).toBeVisible()
      const details = page.getByRole('button', { name: 'Group info', exact: true })
      await details.click()
      await expect(page.getByText('Monthly reading')).toBeVisible()
      await expect(page.locator('.member-list')).toContainText('Owner')
      await page.getByLabel('Search participants').fill('tay')
      await expect(page.locator('.member-list li')).toHaveCount(1)
      await page.keyboard.press('Escape')
      await expect.poll(() => counts.group).toBe(0)
      const composer = page.getByPlaceholder('Message the group…')
      const send = page.getByRole('button', { name: 'Send message', exact: true })
      await expect(send).toHaveCount(0)
      await page.locator('.row').first().hover()
      await page.getByRole('button', { name: 'Reply to message' }).click()
      await expect(page.locator('.quote-draft')).toContainText('Taylor')
      await page.getByRole('button', { name: 'Mention someone' }).click()
      await composer.press('Enter')
      await expect(page.locator('.mention-summary')).toContainText('@Taylor')
      await composer.fill('Chapter two 📚 @tay')
      await expect(page.locator('.mention-summary')).toHaveCount(0)
      await page.locator('.member-picker button').first().click()
      info.name = 'Weekend readers'
      announce()
      await expect(page.locator('.composer-area')).toContainText('Group message to Weekend readers')
      await expect(page.locator('.quote-draft')).toContainText('Taylor')
      await expect(composer).toHaveValue('Chapter two 📚 @555 ')
      expect(sends).toEqual([])
      await send.click()
      const own = page.locator('.row.me')
      await expect(own).toHaveCount(1)
      await expect(own.locator('blockquote')).toContainText('Taylor')
      await expect(own).toContainText('Chapter two 📚')
      await expect(own).toContainText('@Taylor')
      await expect(composer).toHaveValue('')
      await own.hover()
      await own.getByRole('button', { name: 'Reply to message' }).click()
      await expect(page.locator('.quote-draft')).toContainText('You')
      await page.getByLabel('Cancel reply').click()
      expect(sends).toEqual([
        {
          chatId: club.id,
          text: 'Chapter two 📚 @555',
          mentions: ['555@lid'],
          replyTo: last.id,
          operationId: expect.any(String),
        },
      ])
      info.canPost = false
      info.adminsOnly = true
      await details.click()
      await page.getByLabel('Refresh group info').click()
      await expect(page.locator('.group-info')).toContainText('Only admins can post')
      await page.keyboard.press('Escape')
      await expect(composer).toHaveCount(0)
      await expect(page.getByText('Only admins can post in this group')).toBeVisible()
      if (width < 760) await page.getByLabel('Back to chats').click()
      await expect(groups.locator('.tab-count')).toHaveCount(0)
      await expect(personal.locator('.tab-count')).toHaveText('2')
      await page.getByRole('button', { name: 'Personal', exact: true }).click()
      await expect(page.getByText('Alex Green')).toBeVisible()
      await expect(page.getByText('Book club')).toHaveCount(0)
      // Reopen with only history available. The original row must survive exactly once.
      const webp = await page.evaluate(() => {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 64
        canvas.getContext('2d')!.fillRect(0, 0, 32, 32)
        return canvas.toDataURL('image/webp').split(',')[1]
      })
      const sticker = {
        chatId: club.id,
        type: 'attachment',
        from: 'them',
        text: 'Sticker',
        sticker: true,
        canViewPhoto: true,
      }
      messages.unshift(
        { ...sticker, id: 'old', at: last.at - 60000 },
        ...Array.from({ length: 20 }, (_, i) => ({
          chatId: club.id,
          type: 'text',
          from: 'them',
          id: 'earlier' + i,
          text: 'Previous chapter',
          at: last.at - 50000 + i * 1000,
        })),
      )
      messages.push({ ...sticker, id: 'new', at: last.at + 2000 })
      const fetched: string[] = []
      await page.route('**/api/link/photo', (route) => {
        fetched.push(route.request().postDataJSON().messageId)
        return route.fulfill({ body: Buffer.from(webp, 'base64'), contentType: 'image/webp' })
      })
      await groups.click()
      await page.locator('.chat-row').first().click()
      await expect(own).toHaveCount(1)
      await expect(own).toContainText('Chapter two 📚')
      const stickers = page.locator('.sticker img')
      await expect(stickers).toHaveCount(1)
      await expect
        .poll(() => stickers.last().evaluate((el) => (el as HTMLImageElement).naturalWidth))
        .toBe(64)
      expect(fetched).toEqual(['new'])
      await page.locator('.log').evaluate((el) => {
        el.scrollTop = 0
      })
      await expect(stickers).toHaveCount(2)
      expect(fetched).toEqual(['new', 'old'])
      expect(sends).toHaveLength(1)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    },
  )
}
