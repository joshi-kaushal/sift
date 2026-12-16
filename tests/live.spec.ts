import { test, expect } from '@playwright/test'
for (const width of [390, 1366]) {
  test(
    'live incoming updates, offline drafts and ambiguous send reconciliation at ' + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      await page.addInitScript(() => {
        const real = window.fetch
        window.fetch = async (input, init) => {
          if (input !== '/api/link/changes') return real(input, init)
          const encoder = new TextEncoder()
          return new Response(
            new ReadableStream({
              start(controller) {
                controller.enqueue(encoder.encode('ready\n'))
                const event = () => controller.enqueue(encoder.encode('refresh\n'))
                window.addEventListener('simulated-change', event)
                init?.signal?.addEventListener('abort', () => {
                  window.removeEventListener('simulated-change', event)
                  controller.close()
                })
              },
            }),
          )
        }
      })
      await page.route('http://127.0.0.1:3199/', async (route) => {
        const response = await route.fetch()
        await route.fulfill({
          response,
          body: (await response.text()).replace('<html ', '<html data-pairing="true" '),
        })
      })
      const chatId = '123@lid'
      const incoming = {
        id: 'one',
        chatId,
        from: 'them',
        text: 'One',
        at: 1700000000000,
        type: 'text',
      }
      const messages: Record<string, unknown>[] = [incoming]
      let sends = 0
      let operationId = ''
      let reads = 0
      await page.route('**/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname
        if (path.endsWith('/reaction')) {
          expect(route.request().postDataJSON()).toMatchObject({
            chatId,
            messageId: 'confirmed',
            reaction: '👍',
          })
          return route.fulfill({ json: { ok: true } })
        }
        if (path.endsWith('/read')) reads++
        if (path.endsWith('/text')) {
          sends++
          operationId = route.request().postDataJSON().operationId
          if (sends === 1) return route.abort()
          const confirmed = {
            ...incoming,
            from: 'me',
            id: 'confirmed',
            canReact: true,
            operationId,
            text: 'Second reply',
            at: incoming.at + 5000,
          }
          // The gateway can acknowledge before history includes the new send.
          return route.fulfill({ json: confirmed })
        }
        const data: Record<string, unknown> = {
          '/api/link/owner': { setup: false, signedIn: true },
          '/api/link/session': { state: 'connected' },
          '/api/link/personal': {
            chats: [
              { id: chatId, name: 'Taylor', avatar: null, kind: 'personal', last: messages.at(-1) },
            ],
            next: null,
          },
          '/api/link/history': { messages, next: null, earlierUnavailable: true },
        }
        if (!data[path]) return route.abort()
        return route.fulfill({ json: data[path] })
      })
      const signal = () => page.evaluate(() => window.dispatchEvent(new Event('simulated-change')))
      await page.goto('/')
      await page.getByText('Open personal chats').click()
      await expect(page.getByText('Live updates')).toBeVisible()
      await page.getByText('Taylor').click()
      await page.getByText('Enable replies').click()
      const composer = page.getByLabel('Message', { exact: true })
      const send = page.getByRole('button', { name: 'Send message' })
      await composer.fill('Reply')
      messages.push({ ...incoming, id: 'two', text: 'New incoming', at: incoming.at + 1000 })
      await signal()
      await expect(page.locator('.bubble').last()).toContainText('New incoming')
      await expect(composer).toHaveValue('Reply')
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
        window.dispatchEvent(new Event('offline'))
      })
      await expect(send).toBeDisabled()
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
        window.dispatchEvent(new Event('online'))
      })
      await expect(send).toBeEnabled()
      await send.click()
      await expect(page.getByText('Delivery unknown', { exact: false })).toBeVisible()
      await page.getByText('Resend', { exact: true }).click()
      await expect(page.getByRole('dialog')).toContainText('duplicate')
      await page.keyboard.press('Escape')
      messages.push({ ...incoming, id: 'other', text: 'Reply', from: 'me', at: incoming.at + 2000 })
      await signal()
      await expect(page.locator('.bubble')).toHaveCount(4)
      await expect(page.locator('.delivery')).toContainText('Delivery unknown')
      messages.push({
        ...incoming,
        id: 'mine',
        text: 'Reply',
        from: 'me',
        operationId,
        at: incoming.at + 3000,
      })
      await signal()
      await expect(page.locator('.delivery')).toHaveCount(0)
      await expect(page.locator('.bubble')).toHaveCount(4)
      expect(sends).toBe(1)
      await composer.fill('Second reply')
      await send.click()
      await expect(page.locator('.bubble').last()).toContainText('Second reply')
      await expect(page.locator('.delivery')).toHaveCount(0)
      await expect(page.locator('.bubble')).toHaveCount(5)
      await page.locator('.row').last().hover()
      await page.getByRole('button', { name: 'React to message' }).click()
      await page.getByRole('button', { name: 'React with 👍', exact: true }).click()
      await expect(page.getByRole('img', { name: 'You reacted 👍' })).toBeVisible()
      messages.push({
        ...incoming,
        from: 'me',
        text: 'Second reply',
        id: 'confirmed',
        at: incoming.at + 5000,
        myReaction: '👍',
        reaction: '🎉',
        canReact: true,
      })
      await signal()
      await expect(page.getByRole('img', { name: 'Taylor reacted 🎉' })).toBeVisible()
      await expect(page.getByRole('img', { name: 'You reacted 👍' })).toHaveCount(1)
      await expect(page.locator('.bubble')).toHaveCount(5)
      expect(sends).toBe(2)
      expect(reads).toBe(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    },
  )
}
