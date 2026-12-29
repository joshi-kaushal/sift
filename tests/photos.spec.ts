import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'

for (const width of [390, 1366]) {
  test(
    'opens a private photo on demand and shows personal reactions at ' + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 780 })
      await page.context().route('http://127.0.0.1:3199/', async (route) => {
        const response = await route.fetch()
        await route.fulfill({
          response,
          body: (await response.text()).replace('<html ', '<html data-pairing="true" '),
        })
      })
      const chatId = '101@lid'
      const preview = await page.evaluate((portrait) => {
        const canvas = document.createElement('canvas')
        canvas.width = portrait ? 64 : 96
        canvas.height = portrait ? 96 : 64
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = '#326969'
        ctx.fillRect(0, 0, 96, 96)
        return {
          jpeg: canvas.toDataURL('image/jpeg').split(',')[1],
          width: canvas.width,
          height: canvas.height,
        }
      }, width === 390)
      const messages = [
        {
          chatId,
          id: 'one',
          at: 1000,
          from: 'me',
          type: 'text',
          text: 'Beautiful day',
          reaction: '❤️',
          canReact: true,
        },
        {
          chatId,
          id: 'two',
          at: 2000,
          from: 'them',
          type: 'attachment',
          text: 'Photo · A beach walk',
          canViewPhoto: true,
          preview,
          canReact: true,
        },
      ]
      const requests: unknown[] = []
      const sent: { messageId: string; reaction: string }[] = []
      await page.route('**/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname
        if (path.endsWith('/reaction')) {
          const input = route.request().postDataJSON()
          sent.push(input)
          if (sent.length === 4) return route.abort()
          const item = messages.find((m) => m.id === input.messageId)!
          Object.assign(item, { myReaction: input.reaction || undefined })
          return route.fulfill({ json: { ok: true } })
        }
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
      const inline = page.locator('.photo-preview img')
      await expect
        .poll(() => inline.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBe(preview.width)
      const thumbUrl = await inline.getAttribute('src')
      const thumbBox = await inline.boundingBox()
      expect(thumbBox!.width).toBeGreaterThan(130)
      expect(thumbBox!.x + thumbBox!.width).toBeLessThan(width)
      await expect(page.getByRole('dialog')).toHaveCount(0)
      expect(requests).toHaveLength(0)
      await page.getByRole('button', { name: 'View photo' }).click()
      await expect(page.getByRole('alert')).toContainText('expired')
      expect(requests).toEqual([{ chatId, messageId: 'two' }])
      await page.getByRole('button', { name: 'Try again' }).click()
      const dialog = page.getByRole('dialog')
      await expect(dialog.getByRole('heading', { name: 'Photo', exact: true })).toBeVisible()
      await expect(dialog.getByRole('button', { name: 'Previous photo' })).toHaveCount(0)
      await expect(dialog.getByRole('button', { name: 'Next photo' })).toHaveCount(0)
      await expect(dialog.getByRole('group', { name: 'Photos in this group' })).toHaveCount(0)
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
      await page.keyboard.press('Escape')
      const controls = page.getByRole('button', { name: 'React to message', exact: true })
      const openReactions = async (index: number) => {
        await page.locator('.row').nth(index).hover()
        await controls.nth(index).click()
      }
      await openReactions(1)
      await expect(page.getByRole('dialog').getByText('Enable replies')).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'React with 👍', exact: true })).toBeVisible()
      expect(sent).toHaveLength(0)
      await page.keyboard.press('Escape')
      await expect(controls).toHaveCount(2)
      const draft = page.getByRole('textbox', { name: 'Message', exact: true })
      await draft.fill('Still drafting')
      await openReactions(1)
      await expect(page.getByRole('blockquote')).toContainText('A beach walk')
      expect(sent).toHaveLength(0)
      await page.getByRole('button', { name: 'React with 👍', exact: true }).click()
      await expect(page.getByRole('img', { name: 'You reacted 👍' })).toBeVisible()
      expect(sent[0]).toMatchObject({ chatId, messageId: 'two', reaction: '👍' })
      await openReactions(1)
      await page.getByRole('button', { name: 'React with 😂' }).click()
      await expect(page.getByRole('img', { name: 'You reacted 😂' })).toBeVisible()
      await openReactions(1)
      await page.getByRole('button', { name: /Remove my reaction/ }).click()
      await expect(page.getByRole('img', { name: /You reacted/ })).toHaveCount(0)
      expect(sent[2]).toMatchObject({ messageId: 'two', reaction: '' })
      await openReactions(0)
      await page.getByRole('button', { name: 'React with 🎉' }).click()
      await expect(page.getByRole('alert')).toContainText('Couldn’t confirm')
      await page.keyboard.press('Escape')
      expect(sent).toHaveLength(4)
      expect(sent[3]).toMatchObject({ messageId: 'one', reaction: '🎉' })
      await expect(draft).toHaveValue('Still drafting')
      await expect(inline).toHaveAttribute('src', thumbUrl!)
      expect(requests).toHaveLength(2)
      await expect(page.getByRole('img', { name: 'Taylor reacted ❤️' })).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      await page.getByLabel('Search loaded messages').click()
      const search = page.getByPlaceholder('Search loaded messages')
      await search.fill('Beautiful day')
      await expect(page.locator('[data-current-match]')).toContainText('Beautiful day')
      await expect(inline).toHaveAttribute('src', thumbUrl!)
      expect(requests).toHaveLength(2)
      await page.getByLabel('Search loaded messages').click()
      if (width < 760) await page.getByLabel('Back to chats').click()
      await page.getByLabel('Manage device').click()
      await expect(inline).toHaveCount(0)
      await expect
        .poll(() =>
          page.evaluate(
            async (url) =>
              fetch(url!).then(
                () => true,
                () => false,
              ),
            thumbUrl,
          ),
        )
        .toBe(false)
      preview.jpeg = 'AQID'
      await page.getByText('Open personal chats').click()
      await page.getByText('Taylor').click()
      await expect(page.getByRole('button', { name: 'View photo' })).toHaveText('View photo')
      expect(requests).toHaveLength(2)
      await openReactions(1)
      await page.getByRole('button', { name: 'React with 👍', exact: true }).click()
      await expect(page.getByRole('img', { name: 'You reacted 👍' })).toBeVisible()
      await page.reload()
      await page.getByText('Open personal chats').click()
      await page.getByText('Taylor').click()
      await expect(page.getByRole('img', { name: 'You reacted 👍' })).toBeVisible()
      await expect(page.getByRole('img', { name: 'Taylor reacted ❤️' })).toBeVisible()
      expect(sent).toHaveLength(5)
    },
  )
}

for (const width of [390, 1366])
  test(
    'a three-photo grid preserves per-photo actions and on-demand fetching at ' + width,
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
      const jpeg = await page.evaluate(() => {
        const c = document.createElement('canvas')
        c.width = c.height = 32
        return c.toDataURL('image/jpeg').split(',')[1]
      })
      const messages = Array.from({ length: 3 }, (_, i) => ({
        id: 'pic' + i,
        chatId,
        type: 'attachment',
        text: i ? 'Photo' : 'Photo · Lake',
        from: 'them',
        canViewPhoto: true,
        canQuote: true,
        canReact: true,
        preview: { jpeg, width: 32, height: 32 },
        at: 1000 + i,
      }))
      const requested: string[] = []
      await page.route('**/api/**', (route) => {
        const part = new URL(route.request().url()).pathname.split('/').at(-1)!
        if (part === 'photo') {
          const messageId = route.request().postDataJSON().messageId as string
          requested.push(messageId)
          if (messageId === 'pic2') return route.fulfill({ status: 404 })
          return route.fulfill({
            path: resolve('apps/web/public/beach.jpg'),
            contentType: 'image/jpeg',
          })
        }
        const data: Record<string, unknown> = {
          owner: { setup: false, signedIn: true },
          session: { state: 'connected' },
          personal: {
            chats: [
              { id: chatId, name: 'Taylor', kind: 'personal', avatar: null, last: messages[2] },
            ],
            next: null,
          },
          history: { messages, next: null, earlierUnavailable: true },
        }
        return data[part] ? route.fulfill({ json: data[part] }) : route.abort()
      })
      await page.goto('/')
      await page.getByText('Open personal chats').click()
      await page.getByText('Taylor', { exact: true }).click()
      const grid = page.getByRole('group', { name: '3 photos' })
      await expect(grid).toBeInViewport()
      await expect(grid.locator('[data-bubble]')).toHaveCount(3)
      const tiles = grid.getByRole('button', { name: 'View photo' })
      const boxes = await tiles.evaluateAll((els) =>
        els.map((el) => el.getBoundingClientRect().width),
      )
      expect(boxes[1]).toBeGreaterThan(130)
      expect(boxes[0]).toBeGreaterThan(boxes[1] * 1.8)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      expect(requested).toHaveLength(0)
      await tiles.nth(2).click()
      const dialog = page.getByRole('dialog')
      await expect(dialog.getByRole('heading', { name: 'Photo 3 of 3' })).toBeVisible()
      await expect(dialog.getByRole('alert')).toContainText('expired')
      await expect.poll(() => requested).toEqual(['pic2'])
      await page.keyboard.press('ArrowRight')
      await expect(dialog.getByRole('heading', { name: 'Photo 1 of 3' })).toBeVisible()
      await expect(dialog.getByText('Lake', { exact: true })).toBeVisible()
      const firstImage = dialog.getByRole('img', { name: 'Shared photo' })
      await expect
        .poll(() => firstImage.evaluate((el: HTMLImageElement) => el.naturalWidth))
        .toBeGreaterThan(0)
      const firstUrl = await firstImage.getAttribute('src')
      const box = await firstImage.boundingBox()
      expect(box!.x).toBeGreaterThan(0)
      expect(box!.x + box!.width).toBeLessThan(width)
      expect(box!.y + box!.height).toBeLessThan(780)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      expect(requested).toEqual(['pic2', 'pic0'])
      await dialog.getByRole('button', { name: 'Previous photo' }).click()
      await expect(dialog.getByRole('heading', { name: 'Photo 3 of 3' })).toBeVisible()
      await expect(dialog.getByText('Lake', { exact: true })).toHaveCount(0)
      expect(
        await page.evaluate(
          async (src) =>
            fetch(src!).then(
              () => true,
              () => false,
            ),
          firstUrl,
        ),
      ).toBe(false)
      await page.keyboard.press('ArrowLeft')
      await expect(dialog.getByRole('heading', { name: 'Photo 2 of 3' })).toBeVisible()
      await expect
        .poll(() =>
          dialog
            .getByRole('img', { name: 'Shared photo' })
            .evaluate((el: HTMLImageElement) => el.naturalWidth),
        )
        .toBeGreaterThan(0)
      await page.keyboard.press('Home')
      await expect(dialog.getByRole('heading', { name: 'Photo 1 of 3' })).toBeVisible()
      await page.keyboard.press('End')
      await expect(dialog.getByRole('heading', { name: 'Photo 3 of 3' })).toBeVisible()
      await dialog.getByRole('button', { name: 'Photo 2 of 3' }).click()
      await expect(dialog.getByRole('heading', { name: 'Photo 2 of 3' })).toBeVisible()
      expect(
        await dialog.evaluate((el) => el.getBoundingClientRect().width <= window.innerWidth),
      ).toBe(true)
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
    },
  )
