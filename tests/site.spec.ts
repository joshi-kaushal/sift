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
      page.setDefaultTimeout(10000)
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
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto(origin)
      expect({ unexpected, errors }).toEqual({ unexpected: [], errors: [] })
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Make messaging boring again!',
      )
      const phone = page.locator('#preview')
      await expect(phone.getByRole('button', { name: /Personal/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await expect(phone.locator('.person').first()).toContainText('Richard')
      await phone.getByRole('button', { name: /Groups/ }).click()
      await expect(phone.locator('.person')).toHaveCount(4)
      await phone.locator('input').fill('pied')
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
      const client = await page.context().newCDPSession(page)
      const manifest = await client.send('Page.getAppManifest')
      expect(manifest.errors).toEqual([])
      expect(JSON.parse(manifest.data!)).toMatchObject({
        name: 'Sift Demo',
        scope: '/demo/',
        start_url: '/demo/',
        id: '/demo/',
        display: 'standalone',
      })
      await expect(page.getByRole('button', { name: 'Install Sift Demo' })).toBeVisible()
      const openRichard = async () => {
        if (width < 760) await page.getByText('Richard Hendricks', { exact: true }).first().click()
      }
      await openRichard()
      await expect(chat.getByRole('heading')).toContainText('Richard Hendricks')
      await expect(chat.locator('.bubble strong').filter({ hasText: 'Backup' })).toBeVisible()
      await expect(chat.locator('.bubble em').filter({ hasText: 'private' })).toBeVisible()
      await expect(chat.locator('.bubble s').filter({ hasText: 'manual retries' })).toBeVisible()
      await expect(chat.locator('.bubble code').filter({ hasText: 'npm run build' })).toBeVisible()
      await expect(
        chat.locator('.bubble .message-quotation').filter({ hasText: 'Keep WAHA private.' }),
      ).toBeVisible()
      const photoSet = chat.locator('.photo-set')
      await expect(photoSet).toHaveAttribute('data-count', '3')
      await photoSet.locator('.photo-preview').first().click()
      const viewer = page.getByRole('dialog', { name: 'Photo 1 of 3' })
      await expect(viewer).toContainText('Morning light over the valley')
      await viewer.getByRole('button', { name: 'Next photo' }).click()
      await expect(page.getByRole('dialog', { name: 'Photo 2 of 3' })).toContainText(
        'Clouds clearing on the ridge',
      )
      await page.keyboard.press('ArrowRight')
      await expect(page.getByRole('dialog', { name: 'Photo 3 of 3' })).toContainText(
        'Cabin ready for the retreat',
      )
      await page.keyboard.press('Escape')
      await chat
        .getByRole('button', {
          name: /Go to original: Original rollback plan/,
        })
        .click()
      await expect(chat.locator('[data-spotlight="true"]')).toContainText('Original rollback plan:')
      expect(await chat.locator('[data-bubble]').count()).toBeLessThan(100)
      await chat.getByRole('button', { name: 'Back to reply' }).click()
      await expect(chat).toContainText('I think I broke production again.')
      const draft = page.getByLabel('Message', { exact: true })
      await draft.fill('Roll back the deploy')
      await page.getByRole('button', { name: 'Send message' }).click()
      await expect(chat).toContainText('I rolled it back.')
      const last = chat.locator('.row').last()
      await last.hover()
      await last.getByLabel('React to message').click()
      await page.getByRole('button', { name: 'React with 👍', exact: true }).click()
      await expect(chat.getByLabel('You reacted 👍')).toBeVisible()
      await last.hover()
      await last.getByLabel('Reply to message').click()
      await draft.fill('Thanks!')
      await page.getByRole('button', { name: 'Send message' }).click()
      await expect(chat.locator('.quote-block').last()).toContainText('I rolled it back.')
      if (width === 390) {
        await page.getByLabel('Back to chats').click()
        const search = page.getByLabel('Search chats')
        await search.fill('the deploy')
        await search.press('Enter')
        await expect(page.locator('.message-hit').first()).toContainText('Richard Hendricks')
        await page.getByLabel('Clear search').click()
        await page.getByRole('button', { name: 'Groups', exact: true }).click()
        await page.getByText('Pied Piper Engineering', { exact: true }).click()
        await expect(chat.locator('.new-divider')).toContainText('4 new messages')
        await draft.fill('When?')
        await page.getByRole('button', { name: 'Send message' }).click()
        await expect(chat.locator('.row').last()).toContainText('At three. In the garage.')
      }
      if (width === 1366) {
        const erlich = page.locator('.chat-row').filter({ hasText: 'Erlich Bachman' })
        await erlich.click({ button: 'right' })
        await page.getByRole('button', { name: /^Pin chat/ }).click()
        await expect(page.locator('.chat-row').first()).toContainText('Erlich')
        await erlich.click({ button: 'right' })
        await page.getByRole('button', { name: /^Archive chat/ }).click()
        await expect(erlich).toHaveCount(0)
        await page.getByLabel('Archived chats').click()
        await expect(erlich).toBeVisible()
        await page.getByLabel('Back to inbox').click()
        await page.getByText('Richard Hendricks', { exact: true }).first().click()
        await chat.locator('.me .bubble').last().click({ button: 'right' })
        await page.getByText('Edit message', { exact: true }).click()
        await page.getByLabel('Edited text').fill('Back online!')
        await page.getByRole('button', { name: 'Save edit' }).click()
        await expect(chat).toContainText('Back online!')
      }
      const attachment = page.getByLabel('Choose attachment')
      const pdf = {
        name: 'pitch-deck.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.7 demo'),
      }
      await attachment.setInputFiles({ ...pdf, buffer: Buffer.alloc(5 * 1024 * 1024 + 1) })
      await expect(page.getByRole('alert')).toContainText('5 MiB')
      await page.getByRole('button', { name: 'Got it' }).click()
      await attachment.setInputFiles(pdf)
      await page.getByLabel('Caption').fill('Final deck')
      await page.getByRole('dialog').getByRole('button', { name: 'Send', exact: true }).click()
      const link = chat.locator('a[download="pitch-deck.pdf"]')
      await expect(link).toHaveAttribute('href', /^blob:/)
      await expect(link).toContainText('Final deck')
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
      await openRichard()
      await expect(chat).toContainText('I think I broke production again.')
      await expect(chat).not.toContainText('Roll back the deploy')
      await expect(chat.locator('audio')).toHaveCount(0)
      await expect(link).toHaveCount(0)
      if (width === 1366) {
        await page.getByRole('button', { name: 'Emoji' }).click()
        const emojiSearch = page.getByLabel('Search emoji')
        await emojiSearch.fill('rocket')
        await page.locator('.emoji-grid button', { hasText: /^🚀$/ }).click()
        await expect(draft).toHaveValue('🚀')
        await draft.fill('')
        await page.keyboard.press('Control+.')
        await expect(draft).toBeFocused()
        await page.keyboard.press('Control+/')
        await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible()
        await page.keyboard.press('Escape')
        await page.keyboard.press('Control+Shift+f')
        await expect(page.getByPlaceholder('Search loaded messages')).toBeFocused()
        await page.keyboard.press('Escape')
        await page.getByRole('button', { name: 'Settings' }).click()
        await page.getByRole('button', { name: 'Known issues' }).click()
        await expect(page.getByRole('dialog', { name: 'Known issues' })).toContainText(
          'View once messages',
        )
        await page.keyboard.press('Escape')
        await page.getByRole('button', { name: 'New chat' }).click()
        await page.getByLabel('Search by name or phone number').fill('Sample Contact 35')
        await expect(page.getByRole('button', { name: /Sample Contact 35/ })).toBeVisible()
        await page.getByRole('button', { name: /Sample Contact 35/ }).click()
        await expect(chat.getByRole('heading')).toContainText('Sample Contact 35')
        await page.getByText('Richard Hendricks', { exact: true }).first().click()
        await draft.fill('Multi forward sample')
        await page.getByRole('button', { name: 'Send message' }).click()
        const sentRow = chat.locator('.me .bubble').filter({ hasText: 'Multi forward sample' })
        await expect(sentRow).toBeVisible()
        await sentRow.click({ button: 'right' })
        await page.getByRole('button', { name: 'Forward message' }).click()
        await page
          .getByRole('dialog')
          .getByRole('button', { name: /Erlich Bachman/ })
          .click()
        await page.getByRole('dialog').getByRole('button', { name: 'Groups', exact: true }).click()
        await page
          .getByRole('dialog')
          .getByRole('button', { name: /Pied Piper Engineering/ })
          .click()
        await page.getByRole('dialog').getByRole('button', { name: 'Review' }).click()
        const forwardBtn = page.getByRole('dialog').getByRole('button', { name: 'Forward' })
        await expect(forwardBtn).toBeDisabled()
        await page.getByLabel('Send to everyone in the selected groups').check()
        await forwardBtn.click()
        await expect(page.getByRole('dialog')).toHaveCount(0)
        await expect(chat.getByRole('heading')).toContainText('Richard Hendricks')
        await draft.fill('Temporary draft')
        await page.reload()
        await expect(draft).toHaveValue('')
        await expect(chat).toContainText('I think I broke production again.')
      }
      await page.getByRole('link', { name: 'Exit' }).click()
      await page.getByRole('banner').getByRole('link', { name: 'Get started' }).click()
      await expect(
        page.locator('.deploy-actions').getByRole('link', { name: 'Deploy on Render ↗' }),
      ).toHaveAttribute(
        'href',
        'https://render.com/deploy?repo=https://github.com/joshi-kaushal/sift',
      )
      await expect(page.getByRole('link', { name: 'View agents.md ↗' })).toHaveAttribute(
        'href',
        '/deploy/agents.md',
      )
      await page.getByRole('button', { name: 'Copy for agents' }).click()
      await expect(page.locator('#copy-agents span')).toHaveText(/Copied|See agents\.md/)
      const agentsResponse = await page.request.get(origin + '/deploy/agents.md')
      expect(agentsResponse.ok()).toBe(true)
      expect(await agentsResponse.text()).toContain(
        'Never ask the owner to paste secrets into chat',
      )
      await expect(page.locator('#render')).toContainText('not been verified on a real account')
      await expect(page.locator('#signin')).toContainText('Trust this browser for 90 days')
      await expect(page.locator('#link aside')).toContainText('Settings → Privacy')
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      await page.setViewportSize({ width: 320, height: 740 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
      await page.setViewportSize({ width, height: 840 })
      await page.locator('header .brand').click()
      await page.locator('footer a[href="#read-rules"]').click()
      await expect(page.locator('#read-rules')).toContainText('Settings → Privacy')
      await expect(page.getByRole('link', { name: 'Full read rules' })).toHaveAttribute(
        'href',
        'https://github.com/joshi-kaushal/sift#new-messages-ticks-and-read-receipts',
      )
      await page.locator('#read-rules a[href="#counts"]').click()
      await expect(page.locator('#counts')).toHaveAttribute('open', '')
      await expect(page.getByRole('link', { name: 'Source code', exact: true })).toHaveAttribute(
        'href',
        'https://github.com/joshi-kaushal/sift',
      )
      await page.locator('#project summary').click()
      await expect(page.locator('#project p')).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      expect(
        await page.evaluate(() => [...document.images].every((img) => img.naturalWidth > 0)),
      ).toBe(true)
      expect({ unexpected, errors }).toEqual({ unexpected: [], errors: [] })
      await page.close()
    }
  } finally {
    await site.close()
  }
})
