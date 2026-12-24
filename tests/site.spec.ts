import { test, expect } from '@playwright/test'
import { build, preview } from 'vite'

test.use({
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
})
test('public homepage works on mobile and desktop with no private inbox access', async ({
  browser,
}) => {
  test.setTimeout(90000)
  await build({ root: 'site', logLevel: 'error' })
  const site = await preview({
    root: 'site',
    logLevel: 'error',
    preview: { host: '127.0.0.1', port: 0 },
  })
  try {
    const address = site.httpServer.address()
    if (!address || typeof address === 'string') throw new Error('Missing preview port')
    const origin = 'http://127.0.0.1:' + address.port
    for (const width of [390, 1366]) {
      const page = await browser.newPage({
        viewport: { width, height: 840 },
        reducedMotion: 'reduce',
      })
      const unexpected: string[] = []
      await page.route('**/*', (route) => {
        const { origin: target, pathname } = new URL(route.request().url())
        if (
          target !== origin ||
          pathname.startsWith('/api/') ||
          route.request().method() !== 'GET' ||
          ['fetch', 'xhr'].includes(route.request().resourceType())
        ) {
          unexpected.push(pathname)
          return route.abort()
        }
        return route.continue()
      })
      await page.goto(origin)
      const phone = page.locator('#preview')
      await expect(phone.getByRole('button', { name: /Personal/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await expect(phone.locator('.person').first()).toContainText('Maya')
      await phone.getByRole('button', { name: /Groups/ }).click()
      await expect(phone.locator('.person')).toHaveCount(2)
      await phone.locator('input').fill('print')
      await expect(phone.locator('.person')).toHaveCount(1)
      await phone.getByRole('button', { name: 'Use light theme' }).click()
      await expect(phone.locator('.light')).toBeVisible()
      await expect(page.locator('#compare tbody tr')).toHaveCount(5)
      await page.getByRole('link', { name: 'Try demo' }).click()
      await expect(page).toHaveURL(origin + '/demo/')
      await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
        'content',
        /connect-src 'none'/,
      )
      const chat = page.locator('.thread')
      const openMaya = async () => {
        if (width < 760) await page.getByText('Maya Chen', { exact: true }).first().click()
      }
      await openMaya()
      await expect(chat.getByRole('heading')).toContainText('Maya Chen')
      const draft = page.getByLabel('Message', { exact: true })
      await draft.fill('Save me a blue print')
      await page.getByRole('button', { name: 'Send message' }).click()
      await expect(chat).toContainText('Blue it is!')
      const last = chat.locator('.row').last()
      await last.hover()
      await last.getByLabel('React to message').click()
      await page.getByRole('button', { name: 'React with 👍', exact: true }).click()
      await expect(chat.getByLabel('You reacted 👍')).toBeVisible()
      await last.hover()
      await last.getByLabel('Reply to message').click()
      await draft.fill('Thanks!')
      await page.getByRole('button', { name: 'Send message' }).click()
      await expect(chat.locator('.quote-block')).toContainText('Blue it is!')
      if (width === 390) {
        await page.getByLabel('Back to chats').click()
        const search = page.getByLabel('Search chats')
        await search.fill('blue print')
        await search.press('Enter')
        await expect(page.locator('.message-hit').first()).toContainText('Maya Chen')
        await page.getByLabel('Clear search').click()
        await page.getByRole('button', { name: 'Groups', exact: true }).click()
        await page.getByText('Coffee Club', { exact: true }).click()
        await expect(chat.locator('.new-divider')).toContainText('4 new messages')
        await draft.fill('When?')
        await page.getByRole('button', { name: 'Send message' }).click()
        await expect(chat.locator('.row').last()).toContainText('Sunday at ten ☕')
      }
      await page.getByLabel('Record voice note').click()
      const modal = page.getByRole('dialog')
      await expect(modal.getByText(/^0:0[1-9]$/)).toBeVisible()
      await modal.getByRole('button', { name: 'Stop', exact: true }).click()
      await expect(modal.locator('audio')).toBeVisible()
      await modal.getByRole('button', { name: 'Send', exact: true }).click()
      const audio = chat.locator('audio')
      await expect(audio).toHaveAttribute('src', /^blob:/)
      await audio.evaluate((el: HTMLAudioElement) => el.play())
      await expect(chat).toContainText('Got your voice note')
      expect(await page.evaluate(() => document.body.scrollWidth)).toBe(width)
      await page.getByRole('button', { name: 'Reset', exact: true }).click()
      await modal.getByRole('button', { name: 'Reset demo' }).click()
      await openMaya()
      await expect(chat).toContainText('I think we have a winner')
      await expect(chat).not.toContainText('Save me a blue print')
      await expect(chat.locator('audio')).toHaveCount(0)
      if (width === 1366) {
        await draft.fill('Temporary draft')
        await page.reload()
        await expect(draft).toHaveValue('')
        await expect(chat).toContainText('I think we have a winner')
      }
      await page.getByRole('link', { name: 'Exit' }).click()
      await page.locator('header .pill').click()
      await expect(page.locator('#read-rules')).toContainText('Settings → Privacy')
      await page.locator('#read-rules a').click()
      await expect(page.locator('#counts')).toHaveAttribute('open', '')
      await page.locator('footer a[href="#project"]').click()
      await expect(page.locator('#project p')).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      expect(
        await page.evaluate(() => [...document.images].every((img) => img.naturalWidth > 0)),
      ).toBe(true)
      expect(unexpected).toEqual([])
      await page.close()
    }
  } finally {
    await site.close()
  }
})
