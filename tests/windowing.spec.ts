import { expect, test } from '@playwright/test'

for (const width of [390, 1366])
  test(
    'long history windows rows without losing position, quote jumps or receipt identity at ' +
      width,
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
      const messages = Array.from({ length: 450 }, (_, i) => ({
        id: 'm' + i,
        chatId,
        from: i === 449 ? 'me' : 'them',
        type: 'text',
        at: i + 5000,
        receiptEligible: i !== 449,
        text:
          i === 177
            ? 'Find this *star*'
            : 'Item ' + i + (i % 9 === 0 ? '\nA longer message. '.repeat(5) : ''),
        ...(i === 449 ? { quote: { text: 'Find this star', id: 'm177' } } : {}),
      }))
      const viewed: string[][] = []
      await page.route('**/api/**', (route) => {
        const part = new URL(route.request().url()).pathname.split('/').at(-1)!
        if (part === 'history' && route.request().postDataJSON().before) {
          return route.fulfill({
            json: {
              messages: messages
                .slice(0, 30)
                .map((m, i) => ({ ...m, at: i + 2000, id: 'older' + i, text: 'Earlier ' + i })),
              next: null,
              earlierUnavailable: true,
            },
          })
        }
        if (part === 'viewed') {
          viewed.push(route.request().postDataJSON().ids)
          return route.fulfill({ json: { remaining: 0 } })
        }
        const data: Record<string, unknown> = {
          owner: { setup: false, signedIn: true },
          session: { state: 'connected', reads: { personal: true, group: false } },
          personal: {
            chats: [
              { id: chatId, name: 'Rowan', kind: 'personal', avatar: null, last: messages.at(-1) },
            ],
            next: null,
          },
          history: { messages, next: '5:1', earlierUnavailable: false },
        }
        return data[part] ? route.fulfill({ json: data[part] }) : route.abort()
      })
      await page.goto('/')
      await page.getByText('Open personal chats').click()
      await page.getByText('Rowan', { exact: true }).click()
      const log = page.locator('.log')
      const newest = log.locator('[data-message-index="449"]')
      await expect(newest).toBeInViewport()
      await expect.poll(() => viewed.length).toBe(1)
      expect(viewed[0]).toContain('m448')
      expect(viewed[0].every((id) => Number(id.slice(1)) > 420)).toBe(true)
      await expect.poll(() => log.locator('[data-bubble]').count()).toBeLessThan(100)
      await log.getByRole('button', { name: /Go to original/ }).click()
      const original = log.locator('[data-message-index="177"]')
      await expect(original).toBeInViewport()
      await expect(original).toHaveAttribute('data-spotlight', 'true')
      await expect(newest).not.toBeInViewport()
      await page.getByRole('button', { name: 'Back to reply' }).click()
      await expect(newest).toBeInViewport()
      await log.evaluate((el) => {
        el.scrollTop = el.scrollHeight * 0.55
      })
      await expect
        .poll(() =>
          log.locator('[data-bubble]').evaluateAll((nodes) =>
            nodes.some((node) => {
              const rect = node.getBoundingClientRect()
              return rect.top > 120 && rect.bottom < 620
            }),
          ),
        )
        .toBe(true)
      await expect(newest).not.toBeInViewport()
      await expect(log.locator('[data-bubble]').first()).not.toBeInViewport()
      await page.getByLabel('Search loaded messages').click()
      await page.getByPlaceholder('Search loaded messages').fill('Find this')
      await expect(original).toBeInViewport()
      await page.getByLabel('Search loaded messages').click()
      await log.evaluate((el) => {
        el.scrollTop = 0
      })
      const anchor = log.locator('[data-message-index="30"]')
      await expect(anchor).toContainText('Item 0')
      await expect(anchor).toBeInViewport()
      await expect.poll(() => log.locator('[data-bubble]').count()).toBeLessThan(110)
      expect(viewed.length).toBe(1)
    },
  )
