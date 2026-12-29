import { test, expect } from '@playwright/test'

test('linked appearance and known issues stay local', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 })
  await page.emulateMedia({ colorScheme: 'light' })
  // A reload can request the launch page through the service worker.
  await page.context().route('http://127.0.0.1:3199/', async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      body: (await response.text()).replace('<html ', '<html data-pairing="true" '),
    })
  })
  const writes: string[] = []
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname
    if (route.request().method() !== 'GET') writes.push(path)
    const data: Record<string, unknown> = {
      '/api/link/owner': { setup: false, signedIn: true },
      '/api/link/session': { state: 'connected' },
      '/api/link/personal': { chats: [], next: null },
    }
    return data[path] ? route.fulfill({ json: data[path] }) : route.abort()
  })
  await page.goto('/')
  const root = page.locator('html')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Open personal chats').click()
  await button('Settings').click()
  await expect(page.getByRole('dialog')).toHaveCSS('width', '390px')
  await expect(page.getByRole('dialog')).toHaveCSS('height', '740px')
  await button('Appearance').click()
  const black = page.getByRole('switch', { name: 'True black', exact: true })
  await button('Classic').click()
  await expect(black).toBeDisabled()
  await expect(black).toHaveAccessibleDescription('Available in dark mode')
  await expect(root).toHaveAttribute('data-black', 'false')
  await expect(button('System')).toHaveAttribute('aria-pressed', 'true')
  await expect(root).toHaveCSS('color-scheme', 'light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(root).toHaveCSS('color-scheme', 'dark')
  await expect(black).toBeEnabled()
  await black.click()
  await expect(black).toBeChecked()
  await expect(page.getByRole('dialog')).toHaveCSS('background-color', 'rgb(0, 0, 0)')
  await button('Light').click()
  await expect(black).toBeDisabled()
  await expect(black).not.toBeChecked()
  await expect(root).toHaveAttribute('data-black', 'false')
  await expect(root).toHaveCSS('color-scheme', 'light')
  await button('Dark').click()
  await expect(black).toBeChecked()
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(root).toHaveCSS('color-scheme', 'dark')
  await page.goBack()
  await button('Privacy').click()
  await expect(page.getByRole('dialog')).toContainText('Receipts are paused')
  await expect(page.getByRole('switch')).toHaveCount(0)
  await button('Back to settings').click()
  await button('Known issues').click()
  const issues = page.getByRole('dialog', { name: 'Known issues' })
  await expect(issues).toContainText('Status replies')
  await expect(issues).toContainText('View once messages')
  await expect(issues).toContainText('Missing reactions')
  await expect(issues).not.toContainText('Sent audio files')
  expect(await issues.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
  await button('Back to settings').click()
  await expect(button('Appearance')).toContainText('Classic · Dark · True black')
  await button('Keyboard shortcuts').click()
  const guide = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
  await expect(guide).toContainText('New chat')
  expect(await guide.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(button('Settings')).toBeFocused()
  await page.reload()
  await expect(button('Open personal chats')).toBeVisible()
  await expect(root).toHaveCSS('color-scheme', 'dark')
  await expect(root).toHaveAttribute('data-palette', 'Classic')
  await expect(root).toHaveAttribute('data-black', 'true')
  await button('Open personal chats').click()
  await button('Settings').click()
  await button('Appearance').click()
  await expect(button('Dark')).toHaveAttribute('aria-pressed', 'true')
  await expect(black).toBeChecked()
  await button('Reset to defaults').click()
  await expect(black).not.toBeChecked()
  await expect(button('System')).toHaveAttribute('aria-pressed', 'true')
  await expect(button('Sift')).toHaveAttribute('aria-pressed', 'true')
  expect(writes).toEqual([])
})

test('settings still work without persistent storage', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Storage blocked', 'SecurityError')
      },
    })
  })
  await page.context().route('http://127.0.0.1:3199/', async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      body: (await response.text()).replace('<html ', '<html data-pairing="true" '),
    })
  })
  await page.route('**/api/**', (route) => {
    const data: Record<string, unknown> = {
      '/api/link/owner': { setup: false, signedIn: true },
      '/api/link/session': { state: 'connected' },
      '/api/link/personal': { chats: [], next: null },
    }
    const json = data[new URL(route.request().url()).pathname]
    return json ? route.fulfill({ json }) : route.abort()
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Open personal chats' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Appearance' }).click()
  await page.getByRole('button', { name: 'Dark' }).click()
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')
  await expect(page.getByRole('dialog')).toContainText('until you reload')
})

test('desktop palette changes keep the conversation and draft open', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 820 })
  await page.addInitScript(() => localStorage.setItem('theme', 'Dark'))
  await page.context().route('http://127.0.0.1:3199/', async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      body: (await response.text()).replace('<html ', '<html data-pairing="true" '),
    })
  })
  const sent = {
    id: 'true_101@lid_1',
    chatId: '101@lid',
    type: 'text',
    text: 'Hello there',
    at: Date.now(),
    from: 'me',
  }
  await page.route('**/api/**', (route) => {
    const data: Record<string, unknown> = {
      '/api/link/owner': { setup: false, signedIn: true },
      '/api/link/session': { state: 'connected' },
      '/api/link/personal': {
        chats: [
          {
            id: '101@lid',
            name: 'Taylor',
            kind: 'personal',
            avatar: null,
            last: sent,
          },
        ],
        next: null,
      },
      '/api/link/history': { messages: [sent], next: null, earlierUnavailable: true },
    }
    const json = data[new URL(route.request().url()).pathname]
    return json ? route.fulfill({ json }) : route.abort()
  })
  await page.goto('/')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Open personal chats').click()
  await page.getByText('Taylor').click()
  const input = page.getByLabel('Message', { exact: true })
  await input.fill('Unsent')
  const thread = page.locator('.thread')
  const before = await thread.boundingBox()
  await button('Settings').click()
  await button('Appearance').click()
  const panel = page.getByRole('dialog', { name: 'Appearance' })
  await expect(button('Dark')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.chat-row').first()).toBeHidden()
  expect(await thread.boundingBox()).toEqual(before)
  expect((await panel.boundingBox())!.width).toBeCloseTo(before!.x)
  const tiles = panel.locator('.palette-grid button')
  await expect(tiles).toHaveCount(10)
  for (const mode of ['Dark', 'Light']) {
    await button(mode).click()
    const replies = new Set<string>()
    for (const tile of await tiles.all()) {
      await tile.click()
      await expect(tile).toHaveAttribute('aria-pressed', 'true')
      const fill = await page
        .locator('.sample-chat>div')
        .last()
        .evaluate((el) => getComputedStyle(el).backgroundColor)
      replies.add(fill)
      await expect(thread.locator('.me .bubble').first()).toHaveCSS('background-color', fill)
    }
    expect(replies.size).toBe(10)
  }
  await page.keyboard.press('Escape')
  await expect(button('Settings')).toBeFocused()
  await expect(input).toHaveValue('Unsent')
})
