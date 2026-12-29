import { test, expect } from '@playwright/test'
test('Eli’s photo and Maya’s print open their own images', async ({ page }) => {
  await page.goto('/')
  for (const [name, source] of [
    ['Eli Parker', '/beach.jpg'],
    ['Maya Chen', '/lake.svg'],
  ]) {
    await page.locator('.sidebar').getByText(name).click()
    const thumb = page.locator('.art img')
    await expect(thumb).toHaveAttribute('src', source)
    await expect
      .poll(() => thumb.evaluate((el) => (el as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0)
    await thumb.click()
    await expect(page.getByRole('dialog').getByRole('img')).toHaveAttribute('src', source)
    await page.keyboard.press('Escape')
  }
})
test('shows unavailable when a mock image cannot load', async ({ page }) => {
  await page.route('**/beach.jpg', (route) => route.abort())
  await page.goto('/')
  await page.locator('.sidebar').getByText('Eli Parker').click()
  await expect(page.getByText('Photo · Unavailable')).toBeVisible()
})
test('personal first, drafts, keyboard, search and in-memory send', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Maya Chen' })).toBeVisible()
  await expect(page.getByText('Coffee Club')).toHaveCount(0)
  const input = page.getByRole('textbox', { name: 'Message', exact: true })
  await page.keyboard.press('Control+.')
  await expect(input).toBeFocused()
  await input.pressSequentially('Save one')
  await page.keyboard.press('Control+/')
  const guide = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
  await expect(guide).toBeVisible()
  await page.keyboard.press('Control+Shift+f')
  await page.keyboard.press('Escape')
  await expect(guide).toHaveCount(0)
  await expect(input).toBeFocused()
  await expect(page.getByPlaceholder('Search loaded messages')).toHaveCount(0)
  await page.getByText('Arjun Mehta').click()
  await expect(input).toHaveValue('')
  await expect(page.getByLabel('2 unread')).toHaveCount(0)
  await page.getByText('Maya Chen').click()
  await expect(input).toHaveValue('Save one')
  await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
  await expect(input).toHaveValue('Save one')
  await expect(input).toBeFocused()
  await input.press('Shift+Enter')
  await expect(input).toHaveValue('Save one\n')
  await input.pressSequentially('for me!')
  await expect(page.getByLabel('Send message')).toBeEnabled()
  await input.press('Enter')
  await expect(page.locator('.bubble').filter({ hasText: 'for me!' })).toHaveCount(1)
  await expect(input).toHaveValue('')
  await page.keyboard.press('Control+Shift+f')
  await expect(page.getByPlaceholder('Search loaded messages')).toBeFocused()
  await page.getByPlaceholder('Search loaded messages').fill('cabin')
  await expect(page.locator('[data-current-match]')).toContainText(/cabin/i)
  await expect(page.locator('.bubble').last()).toContainText('for me!')
  await page.keyboard.press('Escape')
  await expect(page.getByPlaceholder('Search loaded messages')).toHaveCount(0)
  await expect(input).toBeFocused()
  await page.getByRole('button', { name: 'Groups' }).click()
  await expect(page.getByText('Coffee Club').first()).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Personal' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})
test('search across chats includes groups and jumps to older matches on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 770 })
  await page.goto('/')
  const search = page.getByLabel('Search chats')
  await expect(page.locator('.chat-row').first()).toBeVisible()
  await search.fill('Sunday')
  await search.press('Enter')
  const hits = page.locator('.message-hit')
  await expect(hits.filter({ hasText: 'Coffee Club' })).toHaveCount(1)
  await expect(hits.filter({ hasText: 'Adam West' })).toHaveCount(1)
  await expect(page.locator('.thread')).toHaveCount(0)
  await search.fill('CABIN')
  await page.getByRole('button', { name: 'Search messages in all chats' }).click()
  await expect(hits).toHaveCount(2)
  await hits.filter({ hasText: 'by the water' }).click()
  const current = page.locator('[data-current-match]')
  await expect(current).toContainText('by the water')
  await expect(current).toBeInViewport()
  await expect(page.locator('.in-thread')).toContainText('2 / 2')
  await page.getByRole('button', { name: 'Newer match' }).click()
  await expect(current).toContainText('by the lake')
  const field = page.getByLabel('Search this chat')
  await field.press('Enter')
  await expect(current).toContainText('by the water')
  await field.fill('trip?')
  await expect(page.locator('.in-thread')).toContainText('No matches')
  // A previous mock send can shift the six-message history boundary.
  const earlier = page.getByText('Search earlier messages')
  await earlier.click()
  await expect(page.getByText('I’ll bring it to the studio.')).toBeAttached()
  // Wait for the first page to settle before deciding whether a second is available.
  await expect(page.locator('.search-earlier:disabled')).toHaveCount(0)
  if (await earlier.isVisible()) await earlier.click()
  await expect(current.locator('mark')).toHaveText('trip?')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await page.getByLabel('Back to chats').click()
  await expect(hits).toHaveCount(2)
})
test('mobile list, anchored history and offline draft', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 754 })
  await page.goto('/')
  await expect(page.locator('.thread')).toHaveCount(0)
  await page.getByText('Maya Chen').click()
  const log = page.locator('.log')
  await expect(page.locator('.bubble').first()).toBeVisible()
  const first = page.locator('[data-bubble]').first()
  const before = await first.evaluate((el) => {
    const container = el.closest('.log')!
    container.scrollTop = 0
    return { text: el.textContent, top: el.getBoundingClientRect().top }
  })
  const older = page.getByText('Load earlier messages')
  if (await log.evaluate((el) => el.scrollHeight === el.clientHeight)) await older.click()
  await expect(page.getByText('Anytime.')).toBeAttached()
  await expect.poll(() => log.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  const after = await page
    .locator('[data-bubble]')
    .evaluateAll(
      (nodes, text) => nodes.find((n) => n.textContent === text)?.getBoundingClientRect().top,
      before.text,
    )
  expect(Math.abs(after! - before.top)).toBeLessThan(2)
  expect(await page.locator('body').evaluate((el) => el.scrollWidth)).toBe(390)
  await context.setOffline(true)
  await page.getByPlaceholder('Write a message…').fill('Offline draft')
  await expect(page.getByLabel('Send message')).toBeDisabled()
  await context.setOffline(false)
  await expect(page.getByLabel('Send message')).toBeEnabled()
  await page.getByLabel('Back to chats').click()
  await expect(page.getByPlaceholder('Search chats')).toBeVisible()
})
test('unknown delivery does not trigger a retry', async ({ page }) => {
  let attempts = 0
  await page.route('**/api/messages/text', (route) => {
    attempts++
    return route.abort()
  })
  await page.goto('/')
  await page.getByPlaceholder('Write a message…').fill('test timeout')
  await page.getByLabel('Send message').click()
  await expect(page.getByText('Delivery unknown', { exact: false })).toBeVisible()
  await page.getByText('Resend').click()
  await expect(page.getByText(/could create a duplicate/)).toBeVisible()
  await page.keyboard.press('Escape')
  expect(attempts).toBe(1)
})
test('a list preview does not send a read receipt', async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 670 })
  const reads: string[] = []
  page.on('request', (r) => {
    if (r.url().endsWith('/read')) reads.push(r.url())
  })
  await page.goto('/')
  await page.getByPlaceholder('Search chats').fill('Sofia')
  await expect(page.getByText('Sofia Reyes')).toBeVisible()
  expect(reads).toEqual([])
})
test('a lost response reconciles through history without sending twice', async ({ page }) => {
  let attempts = 0
  await page.route('**/api/messages/text', async (route) => {
    attempts++
    await route.fetch()
    await route.abort()
  })
  await page.goto('/')
  await page.getByPlaceholder('Write a message…').fill('Response dropped')
  await page.getByLabel('Send message').click()
  const item = page.locator('.bubble').filter({ hasText: 'Response dropped' })
  await expect(item.locator('time')).toBeVisible()
  await expect(item).toHaveCount(1)
  expect(attempts).toBe(1)
})
