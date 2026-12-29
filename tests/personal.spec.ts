import { test, expect } from '@playwright/test'

test('global message search stays passive and keeps a partial result usable', async ({ page }) => {
  await page.route('http://127.0.0.1:3199/', async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      body: (await response.text()).replace('<html ', '<html data-pairing="true" '),
    })
  })
  const chat = { id: '111@lid', name: 'Reader', kind: 'personal', last: null, avatar: null }
  const group = { ...chat, id: '123@g.us', kind: 'group', name: 'Book club' }
  const hit = { id: 'one', at: 1700000000000, text: 'A [draft] for you' }
  const posts: string[] = []
  await page.route('**/api/**', (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname.split('/').at(-1)!
    if (request.method() === 'POST') posts.push(path)
    expect(url.search).not.toContain('draft')
    if (path === 'search') {
      expect(request.postDataJSON()).toEqual({
        term: '[draft]',
        pages: [{ chatId: chat.id }, { chatId: group.id }],
      })
      return route.fulfill({ json: [{ hits: [hit], next: null }, null] })
    }
    const data: Record<string, unknown> = {
      owner: { setup: false, signedIn: true },
      session: { state: 'connected', reads: { personal: true, group: true } },
      personal: {
        chats: url.searchParams.get('scope') === 'All' ? [chat, group] : [chat],
        next: null,
      },
      history: {
        messages: [{ ...hit, chatId: chat.id, from: 'them', type: 'text', receiptEligible: true }],
        next: null,
        earlierUnavailable: false,
      },
    }
    return data[path] ? route.fulfill({ json: data[path] }) : route.abort()
  })
  await page.goto('/')
  await page.getByText('Open personal chats').click()
  await expect(page.locator('.chat-row')).toHaveCount(1)
  const field = page.getByLabel('Search loaded chats')
  await field.fill('[draft]')
  expect(posts).toEqual([])
  await field.press('Enter')
  await expect(page.getByText(/Results are incomplete/)).toBeVisible()
  await expect(page.locator('.message-hit mark')).toHaveText('[draft]')
  expect(posts).toEqual(['search'])
  await field.press('ArrowDown')
  await expect(page.locator('.message-hit')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-current-match] mark')).toHaveText('[draft]')
  await expect(page.getByRole('textbox', { name: 'Message', exact: true })).not.toBeFocused()
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill('Keep my words')
  await page.keyboard.press('Escape')
  await page.locator('.message-hit').click()
  await expect(page.getByLabel('Search this chat')).toHaveValue('[draft]')
  await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveValue(
    'Keep my words',
  )
  expect(posts).toEqual(['search', 'history'])
})

for (const width of [390, 1366]) {
  test('personal composer starts ready and passive at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.route('http://127.0.0.1:3199/', async (route) => {
      const response = await route.fetch()
      await route.fulfill({
        response,
        body: (await response.text()).replace('<html ', '<html data-pairing="true" '),
      })
    })
    const requests: string[] = []
    const last = {
      id: 'example',
      chatId: '999@lid',
      from: 'them',
      at: 1700000000000,
      type: 'text',
      text: 'Test preview',
    }
    await page.route('**/api/**', async (route) => {
      const path = new URL(route.request().url()).pathname
      requests.push(route.request().method() + ' ' + path)
      const response: Record<string, unknown> = {
        '/api/link/owner': { setup: false, signedIn: true },
        '/api/link/session': { state: 'connected' },
        '/api/link/personal': {
          chats: [
            {
              id: last.chatId,
              name: 'Test Reader',
              avatar: null,
              kind: 'personal',
              last,
              unread: 2,
            },
          ],
          next: null,
        },
        '/api/link/history': route.request().postDataJSON()?.before
          ? {
              messages: [{ ...last, id: 'older', at: last.at - 60000, text: 'Earlier message' }],
              next: null,
              earlierUnavailable: true,
            }
          : {
              messages: [
                { ...last, id: 'previous', at: last.at - 1000, text: 'Previous message' },
                last,
              ],
              next: '1699999999:1',
              earlierUnavailable: false,
            },
      }
      if (!response[path]) return route.abort()
      return route.fulfill({ json: response[path] })
    })
    await page.goto('/')
    const open = page.getByRole('button', { name: 'Open personal chats' })
    await expect(open).toBeVisible()
    expect(requests).not.toContain('GET /api/link/personal')
    await open.click()
    await expect(page.getByText('Test Reader')).toBeVisible()
    await expect(page.getByText('Previous message')).toHaveCount(0)
    expect(requests).not.toContain('POST /api/link/history')
    const listSearch = page.getByLabel('Search loaded chats')
    if (width > 760) {
      await page.keyboard.press('Control+k')
      await expect(listSearch).toBeFocused()
      await listSearch.fill('Reader')
      await page.keyboard.press('ArrowDown')
      await expect(page.locator('.chat-row')).toBeFocused()
      await page.keyboard.press('ArrowUp')
      await expect(listSearch).toBeFocused()
      expect(requests).not.toContain('POST /api/link/history')
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Enter')
    } else await page.getByText('Test Reader').click()
    const bubbles = page.locator('.bubble')
    await expect(bubbles).toHaveCount(2)
    const composer = page.getByRole('textbox', { name: 'Message', exact: true })
    if (width > 760) await expect(composer).toBeFocused()
    else await expect(composer).not.toBeFocused()
    await expect(bubbles.first()).toContainText('Previous message')
    await expect(bubbles.last()).toContainText('Test preview')
    await page.getByRole('button', { name: 'Load earlier messages' }).click()
    await expect(bubbles).toHaveCount(3)
    await expect(bubbles.first()).toContainText('Earlier message')
    await expect(page.getByText('Earlier history is unavailable')).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toBeVisible()
    await expect(page.getByText('Enable replies')).toHaveCount(0)
    await expect(page.getByLabel('Read receipts')).toHaveAttribute('title', /off/)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    if (width < 760) {
      await page.keyboard.press('Control+k')
      await expect(listSearch).toBeFocused()
    } else {
      await page.keyboard.press('Meta+k')
      await expect(listSearch).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(listSearch).toHaveValue('')
      await expect(bubbles).toHaveCount(3)
      await page.keyboard.press('Control+.')
      await page.keyboard.press('Escape')
      await expect(bubbles).toHaveCount(0)
      await expect(listSearch).toBeFocused()
    }
    await page.getByLabel('Manage device').click()
    await expect(open).toBeVisible()
    await expect(page.getByText('Test Reader')).toHaveCount(0)
    expect(requests.filter((req) => req.startsWith('POST'))).toEqual([
      'POST /api/link/history',
      'POST /api/link/history',
    ])
  })
}
