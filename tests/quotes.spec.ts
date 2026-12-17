import { test, expect, type Page } from '@playwright/test'
import type { ReplyRequest } from '@sift/shared'

async function linked(page: Page, media = false) {
  await page.route('http://127.0.0.1:3199/', async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      body: (await response.text()).replace('<html ', '<html data-pairing="true" '),
    })
  })
  const chatId = '101@lid'
  const original = {
    chatId,
    id: 'false_101@lid_FIRST',
    from: 'them',
    type: 'text',
    text: 'A walk tomorrow?',
    at: 1000,
    canReact: true,
    canQuote: true,
  }
  const second = {
    ...original,
    id: 'true_101@lid_NEXT',
    canReact: media ? undefined : true,
    from: 'me',
    text: media ? 'Voice note' : 'Maybe!',
    type: media ? 'attachment' : 'text',
    at: 2000,
  }
  const chats = [
    { id: chatId, name: 'Alex', last: second },
    { id: '222@lid', name: 'Lee', last: null },
  ].map((chat) => ({ ...chat, kind: 'personal', avatar: null }))
  const sends: ReplyRequest[] = []
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/text')) {
      const input = route.request().postDataJSON()
      sends.push(input)
      if (sends.length === 1) return route.abort()
      return route.fulfill({
        json: {
          ...second,
          id: 'true_101@lid_NEW',
          text: input.text,
          at: 3000,
          operationId: input.operationId,
        },
      })
    }
    if (path.endsWith('/history')) {
      const messages = route.request().postDataJSON().chatId === chatId ? [original, second] : []
      return route.fulfill({ json: { messages, next: null, earlierUnavailable: true } })
    }
    const routes: Record<string, unknown> = {
      '/api/link/owner': { setup: false, signedIn: true },
      '/api/link/session': { state: 'connected' },
      '/api/link/personal': { chats, next: null },
    }
    if (!routes[path]) return route.abort()
    await route.fulfill({ json: routes[path] })
  })
  await page.goto('/')
  await page.getByText('Open personal chats').click()
  await page.getByText('Alex', { exact: true }).click()
  await expect(page.locator('.row')).toHaveCount(2)
  return sends
}

test('the whole row reveals actions and quoted drafts survive a chat switch and a deliberate resend', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 800 })
  const sends = await linked(page)
  const row = page.locator('.row').first()
  const actions = row.locator('.row-actions')
  const other = page.locator('.row').last()
  const choose = row.getByRole('button', { name: 'Reply to message' })
  await page.mouse.move(0, 0)
  await expect(actions).toHaveCSS('opacity', '0')
  const rect = await row.boundingBox()
  const bubble = await row.locator('.bubble').boundingBox()
  const x = rect!.x + rect!.width - 10
  expect(x).toBeGreaterThan(bubble!.x + bubble!.width)
  await page.mouse.move(x, bubble!.y + 10)
  await expect(actions).toHaveCSS('opacity', '1')
  await expect(other.locator('.row-actions')).toHaveCSS('opacity', '0')
  await page.mouse.move(0, 0)
  await expect(actions).toHaveCSS('opacity', '0')
  await page.getByLabel('Search loaded messages').focus()
  await page.keyboard.press('Tab')
  await expect(row.getByRole('button', { name: 'React to message' })).toBeFocused()
  await expect(actions).toHaveCSS('opacity', '1')
  await page.keyboard.press('Tab')
  await expect(choose).toBeFocused()
  await page.keyboard.press('Enter')
  const quote = page.locator('.quote-draft')
  await expect(quote).toContainText('A walk tomorrow?')
  const composer = page.getByRole('textbox', { name: 'Message', exact: true })
  await composer.fill('Yes at six')
  await page.getByText('Lee', { exact: true }).click()
  await expect(quote).toHaveCount(0)
  await page.locator('.chat-row').filter({ hasText: 'Alex' }).click()
  await expect(quote).toContainText('A walk tomorrow?')
  await page.getByLabel('Cancel reply').click()
  await expect(quote).toHaveCount(0)
  await expect(composer).toHaveValue('Yes at six')
  await row.hover()
  await choose.click()
  await composer.press('Enter')
  await expect(page.locator('.delivery')).toContainText('Delivery unknown')
  await expect(page.locator('.row').last().locator('blockquote')).toContainText('A walk tomorrow?')
  expect(sends).toHaveLength(1)
  await page.getByText('Resend', { exact: true }).click()
  await page.getByText('Send again', { exact: true }).click()
  await expect(page.locator('.delivery')).toHaveCount(0)
  expect(sends.map((m) => m.replyTo)).toEqual(['false_101@lid_FIRST', 'false_101@lid_FIRST'])
  expect(sends[0].operationId).not.toBe(sends[1].operationId)
  await expect(page.locator('.row').last().locator('blockquote')).toContainText('A walk tomorrow?')
})

for (const media of [false, true]) {
  test(
    'quote my own ' + (media ? 'voice note' : 'text') + ' from the right-hand row',
    async ({ page }) => {
      const sends = await linked(page, media)
      const row = page.locator('.row.me').last()
      await row.hover()
      await row.getByRole('button', { name: 'Reply to message' }).click()
      await expect(page.locator('.quote-draft')).toContainText('You')
      await expect(page.locator('.quote-draft')).toContainText(media ? 'Voice note' : 'Maybe!')
      const composer = page.getByRole('textbox', { name: 'Message', exact: true })
      await expect(composer).toBeFocused()
      await composer.fill('And one more thing')
      await composer.press('Enter')
      await expect(page.locator('.delivery')).toContainText('Delivery unknown')
      expect(sends.map((m) => m.replyTo)).toEqual(['true_101@lid_NEXT'])
    },
  )
}

test.describe('touch message controls', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 760 } })
  test('tap the message row to reveal the actions, then quote your own text', async ({ page }) => {
    const sends = await linked(page)
    const row = page.locator('.row').last()
    await expect(row.locator('.row-actions')).toHaveCSS('opacity', '0')
    await row.tap({ position: { x: 10, y: 15 } })
    await expect(row.locator('.row-actions')).toHaveCSS('opacity', '1')
    await row.getByRole('button', { name: 'Reply to message' }).tap()
    await expect(page.locator('.quote-draft')).toContainText('You')
    await expect(page.locator('.quote-draft')).toContainText('Maybe!')
    await expect(page.locator('.quote-draft')).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
    const composer = page.getByRole('textbox', { name: 'Message', exact: true })
    await expect(composer).toBeFocused()
    await composer.fill('Following up')
    await page.getByRole('button', { name: 'Send message' }).tap()
    await expect(page.locator('.delivery')).toContainText('Delivery unknown')
    expect(sends.map((m) => m.replyTo)).toEqual(['true_101@lid_NEXT'])
  })
})
