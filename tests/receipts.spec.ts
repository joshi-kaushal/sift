import { test, expect } from '@playwright/test'
import type { Viewed } from '@sift/shared'
test('independent account switches and focused receipts', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 780 })
  await page.context().route('http://127.0.0.1:3199/', async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      body: (await response.text()).replace('<html ', '<html data-pairing="true" '),
    })
  })
  const chatId = '101@lid'
  const views: Viewed[] = []
  const reads = { personal: true, group: true }
  let rejectSave = false
  const messages = Array.from({ length: 26 }, (_, i) => ({
    chatId,
    id: 'msg' + i,
    at: 1700000000000 + i * 1000,
    text: 'Fictional message ' + i,
    type: 'text',
    from: i === 24 ? 'me' : 'them',
    receiptEligible: i !== 24,
    newInSift: i === 25,
    delivery: i === 24 ? 'read' : undefined,
  }))
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/reads')) {
      if (rejectSave) return route.fulfill({ status: 503 })
      const { kind, enabled } = route.request().postDataJSON()
      expect(['personal', 'group']).toContain(kind)
      reads[kind as keyof typeof reads] = enabled
      return route.fulfill({ json: reads })
    }
    if (path.endsWith('/viewed')) {
      views.push(route.request().postDataJSON())
      return route.fulfill({ json: { remaining: 0 } })
    }
    const data: Record<string, unknown> = {
      '/api/link/owner': { setup: false, signedIn: true },
      '/api/link/session': { state: 'connected', reads },
      '/api/link/personal': {
        chats: [
          {
            id: chatId,
            name: 'Jordan',
            avatar: null,
            kind: 'personal',
            last: messages.at(-1),
            newInSift: views.length ? undefined : 1,
          },
        ],
        next: null,
      },
      '/api/link/history': { messages, earlierUnavailable: true, next: null },
    }
    if (!data[path]) return route.abort()
    return route.fulfill({ json: data[path] })
  })
  await page.clock.install()
  await page.goto('/')
  await expect(page.getByText(/Read receipts start on/)).toBeVisible()
  await page.getByText('Open personal chats').click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Privacy', exact: true }).click()
  const personal = page.getByRole('switch', { name: 'Mark personal chats as read' })
  const groups = page.getByRole('switch', { name: 'Mark group chats as read' })
  await expect(personal).toBeChecked()
  await expect(groups).toBeChecked()
  await groups.click()
  await expect(groups).not.toBeChecked()
  await expect(personal).toBeChecked()
  await personal.click()
  await expect(personal).not.toBeChecked()
  await page.reload()
  await page.getByText('Open personal chats').click()
  await expect(page.getByLabel('1 new in Sift')).toBeVisible()
  await expect(page.locator('.filters .tab-count')).toHaveText('1')
  expect(views).toHaveLength(0)
  await page.getByText('Jordan').click()
  await expect(page.getByText('1 new message', { exact: true })).toBeInViewport()
  const eye = page.getByRole('button', { name: 'Read receipts', exact: true })
  await expect(eye).toHaveAttribute('title', /off/)
  await expect(page.getByRole('img', { name: 'Read', exact: true })).toBeVisible()
  await expect.poll(() => views.length).toBe(1)
  expect(views[0]).toEqual({ latest: 'msg25', chatId, ids: ['msg25'], receipts: false })
  await expect(page.getByLabel('1 new in Sift')).toHaveCount(0)
  await expect(page.locator('.filters .tab-count')).toHaveCount(0)
  const log = page.locator('.log')
  await log.evaluate((el) => {
    el.scrollTop = 0
  })
  await eye.click()
  await expect(groups).not.toBeChecked()
  await personal.click()
  await expect(personal).toBeChecked()
  await expect(groups).not.toBeChecked()
  await page.keyboard.press('Escape')
  await expect(eye).toHaveAttribute('title', /on ·/)
  // Wait past the visibility debounce while the newest message is offscreen.
  await page.clock.fastForward(800)
  expect(views).toHaveLength(1)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => false })
  })
  await log.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await page.clock.fastForward(800)
  expect(views).toHaveLength(1)
  await page.evaluate(() => {
    Reflect.deleteProperty(document, 'hasFocus')
    window.dispatchEvent(new Event('focus'))
  })
  await page.getByLabel('Search loaded messages').click()
  await log.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await page.clock.fastForward(800)
  expect(views).toHaveLength(1)
  await page.getByLabel('Search loaded messages').click()
  await expect.poll(() => views.length).toBe(2)
  expect(views[1].receipts).toBe(true)
  expect(views[1].ids).toContain('msg25')
  expect(views[1].ids).not.toContain('msg24')
  expect(views[1].ids).not.toContain('msg0')
  await eye.click()
  await personal.click()
  await expect(personal).not.toBeChecked()
  await page.keyboard.press('Escape')
  await expect(eye).toHaveAttribute('title', /off/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1366)
  await eye.click()
  rejectSave = true
  await groups.click()
  await expect(page.getByRole('alert')).toContainText('Couldn’t confirm')
  rejectSave = false
  await page.getByRole('button', { name: 'Retry saving' }).click()
  await expect(groups).toBeChecked()
  await expect(personal).not.toBeChecked()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

for (const width of [390, 1366]) {
  test(`opens at the first new message across pages and clears the badge at the end (${width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 780 })
    await page.route('http://127.0.0.1:3199/', async (route) => {
      const response = await route.fetch()
      await route.fulfill({
        response,
        body: (await response.text()).replace('<html ', '<html data-pairing="true" '),
      })
    })
    const chatId = '101@lid'
    const views: Viewed[] = []
    let overviews = 0
    let releaseList: () => void
    const delayedList = new Promise<void>((resolve) => {
      releaseList = resolve
    })
    const messages = Array.from({ length: 40 }, (_, i) => ({
      chatId,
      id: 'msg' + i,
      at: 1700000000000 + i * 1000,
      text: i === 39 && width === 390 ? 'Tall message '.repeat(180) : 'Fictional message ' + i,
      type: 'text',
      from: 'them',
      receiptEligible: true,
    }))
    await page.route('**/api/**', async (route) => {
      const path = new URL(route.request().url()).pathname
      if (path.endsWith('/viewed')) {
        views.push(route.request().postDataJSON())
        return route.fulfill({ json: { remaining: 0, counts: { personal: 0, group: 0 } } })
      }
      const unread = !views.length
      if (path.endsWith('/personal') && ++overviews === 2 && width === 1366) await delayedList
      if (path.endsWith('/history')) {
        const older = !!route.request().postDataJSON().before
        return route.fulfill({
          json: {
            messages: messages
              .map((m, i) => ({ ...m, newInSift: unread && i >= 4 }))
              .slice(older ? 0 : 10, older ? 10 : 40),
            next: older ? null : 'earlier',
            earlierUnavailable: false,
            arrivals: !older && unread ? { count: 36, through: 45 } : undefined,
          },
        })
      }
      const data: Record<string, unknown> = {
        '/api/link/owner': { setup: false, signedIn: true },
        '/api/link/session': { state: 'connected', reads: { personal: true, group: true } },
        '/api/link/personal': {
          chats: [
            {
              id: chatId,
              name: 'Jordan',
              avatar: null,
              kind: 'personal',
              last: messages.at(-1),
              newInSift: unread ? 36 : undefined,
            },
          ],
          next: null,
          counts: { personal: unread ? 1 : 0, group: 0 },
        },
      }
      if (!data[path]) return route.abort()
      return route.fulfill({ json: data[path] })
    })
    await page.clock.install()
    await page.goto('/')
    await page.getByText('Open personal chats').click()
    await expect(page.getByLabel('36 new in Sift')).toBeVisible()
    await page.getByText('Jordan').click()
    await expect(page.getByText('36 new messages')).toBeInViewport()
    const first = page.locator('.new-divider + .row > [data-bubble]')
    await expect(first).toContainText('Fictional message 4')
    await expect(first).toBeInViewport()
    const last = page.locator('[data-bubble]').last()
    await expect(last).not.toBeInViewport()
    if (width === 1366) {
      // Hold a reconnect response until after the local read has been confirmed.
      await page.evaluate(() => window.dispatchEvent(new Event('online')))
      await expect.poll(() => overviews).toBe(2)
    }
    await page.clock.fastForward(800)
    expect(views).toHaveLength(0)
    await page.locator('.log').evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
    await expect.poll(() => views.length).toBe(1)
    expect(views[0]).toMatchObject({ chatId, latest: 'msg39', through: 45 })
    expect(views[0].ids).not.toContain('msg4')
    if (width === 390) expect(views[0]).toMatchObject({ ids: [], receipts: false })
    else expect(views[0].ids).toContain('msg39')
    if (width === 390) await page.getByRole('button', { name: 'Back to chats' }).click()
    else await page.keyboard.press('Escape')
    await expect(page.getByLabel('36 new in Sift')).toHaveCount(0)
    if (width === 1366) {
      releaseList!()
      await expect.poll(() => overviews).toBe(3)
    }
    await expect(page.locator('.filters .tab-count')).toHaveCount(0)
    await page.locator('.chat-row').getByText('Jordan').click()
    await expect(last).toBeInViewport()
    await expect(page.locator('.new-divider')).toHaveCount(0)
  })
}
