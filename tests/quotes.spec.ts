import { test, expect, type Page } from '@playwright/test'
import type { MessageAction, ReplyRequest } from '@sift/shared'

async function linked(page: Page, media = false, sentAt = Date.now(), specialReplies = false) {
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
    at: sentAt - 1000,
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
    at: sentAt,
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
          at: sentAt + 1000,
          operationId: input.operationId,
        },
      })
    }
    if (path.endsWith('/history')) {
      const thread = specialReplies
        ? [
            { ...original, quote: { kind: 'status', text: 'Reply to status' } },
            {
              chatId,
              id: 'false_101@lid_ONCE',
              at: sentAt - 500,
              from: 'them',
              type: 'attachment',
              viewOnce: true,
              text: 'View once message',
            },
            { ...second, quote: { kind: 'viewOnce', text: 'Reply to view once message' } },
          ]
        : [original, second]
      const messages = route.request().postDataJSON().chatId === chatId ? thread : []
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
  await expect(page.locator('.row')).toHaveCount(specialReplies ? 3 : 2)
  return sends
}

test('shows status and view once reply context without a media action', async ({ page }) => {
  await linked(page, false, Date.now(), true)
  for (const width of [1366, 390]) {
    await page.setViewportSize({ width, height: 760 })
    const rows = page.locator('.row')
    await expect(rows.first().locator('blockquote')).toContainText('Reply to status')
    await expect(rows.nth(1)).toContainText('Check WhatsApp on your phone')
    await expect(rows.nth(1).locator('img, audio, video, button')).toHaveCount(0)
    await expect(rows.last().locator('blockquote')).toContainText('Reply to view once message')
    expect(
      await page
        .locator('.reply-kind')
        .evaluateAll((nodes) => nodes.every((el) => el.scrollWidth <= el.clientWidth)),
    ).toBe(true)
  }
})

test('edit window expires without discarding the draft', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  const now = Date.now()
  await page.clock.install({ time: now })
  await linked(page, false, now - 14 * 60_000)
  const mine = page.locator('.row.me')
  await mine.hover()
  await mine.getByRole('button', { name: 'More message actions' }).click()
  const dialog = page.getByRole('dialog')
  const button = (name: string) => dialog.getByRole('button', { name, exact: true })
  await button('Edit message').click()
  const draft = dialog.getByLabel('Edited text')
  await draft.fill('Keep this correction')
  await expect(button('Save edit')).toBeEnabled()
  await page.clock.fastForward(60_000)
  await expect(button('Save edit')).toBeDisabled()
  await expect(draft).toHaveValue('Keep this correction')
  await expect(dialog).toContainText('15-minute edit window has closed')
  await button('Close').click()
  await mine.hover()
  await mine.getByRole('button', { name: 'More message actions' }).click()
  await expect(button('Edit message')).toHaveCount(0)
  await expect(dialog).toContainText('15-minute edit window has closed')
  await expect(button('Delete for everyone')).toBeEnabled()
  await expect(button('Forward message')).toBeEnabled()
})

test('message actions keep drafts and require explicit confirmation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  const sends = await linked(page)
  const requests: MessageAction[] = []
  await page.route('**/api/link/action', async (route) => {
    requests.push(route.request().postDataJSON())
    if (requests.length === 4) return route.abort()
    return route.fulfill({ json: { ok: true } })
  })
  const mine = page.locator('.row.me')
  const incoming = page.locator('.row.them')
  const menu = async (row: typeof mine) => {
    await row.hover()
    await row.getByRole('button', { name: 'More message actions' }).click()
  }
  const modal = page.getByRole('dialog')
  const button = (name: string) => modal.getByRole('button', { name, exact: true })
  const draft = page.getByRole('textbox', { name: 'Message', exact: true })
  await draft.fill('Keep this draft')
  await menu(mine)
  await expect(modal).toHaveClass(/action-popover/)
  await expect(modal).toBeInViewport({ ratio: 0.99 })
  await draft.click()
  await expect(modal).toHaveCount(0)
  await menu(mine)
  await button('Edit message').click()
  await expect(modal).toHaveClass('modal')
  await expect(button('Save edit')).toBeDisabled()
  await page.getByLabel('Edited text').fill('Yes please')
  expect(requests).toEqual([])
  await button('Save edit').click()
  await expect(mine).toContainText('Yes please')
  await expect(mine).toContainText('Edited')
  await expect(draft).toHaveValue('Keep this draft')
  await menu(incoming)
  await expect(button('Edit message')).toHaveCount(0)
  await expect(button('Delete for everyone')).toHaveCount(0)
  await button('Forward message').click()
  await modal.getByText('Lee', { exact: true }).click()
  await button('Review').click()
  await expect(modal).toContainText('Lee')
  expect(requests).toHaveLength(1)
  await button('Forward').click()
  await expect(modal).toHaveCount(0)
  await expect(page.locator('.thread header')).toContainText('Lee')
  await page.getByLabel('Back to chats').click()
  await page.locator('.chat-row').filter({ hasText: 'Alex' }).click()
  await expect(draft).toHaveValue('Keep this draft')
  // Reopening retrieves the original fixture from history. Confirm against what is visible.
  await expect(mine).toContainText('Maybe!')
  await menu(mine)
  await button('Delete for everyone').click()
  await expect(modal).toContainText('This cannot be undone')
  await button('Close').click()
  expect(requests).toHaveLength(2)
  await menu(mine)
  await button('Delete for everyone').click()
  await button('Delete for everyone').click()
  await expect(mine).toContainText('Message deleted')
  await expect(mine.locator('.row-actions')).toHaveCount(0)
  await menu(incoming)
  await button('Forward message').click()
  await modal.getByText('Lee', { exact: true }).click()
  await button('Review').click()
  await button('Forward').click()
  await expect(modal).toContainText('Check WhatsApp')
  await expect(button('Forward')).toHaveCount(0)
  expect(requests).toMatchObject([
    { action: 'edit', messageId: 'true_101@lid_NEXT', text: 'Yes please' },
    { action: 'forward', messageId: 'false_101@lid_FIRST', destination: '222@lid' },
    { action: 'delete', messageId: 'true_101@lid_NEXT', expected: 'Maybe!' },
    { action: 'forward', destination: '222@lid' },
  ])
  expect(sends).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})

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
  await page.getByLabel('Emoji', { exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByLabel('Emoji', { exact: true })).toHaveAttribute('aria-expanded', 'false')
  await expect(quote).toBeVisible()
  await composer.press('Escape')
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
  test('Enter adds a line on touch and only Send dispatches the draft', async ({ page }) => {
    const sends = await linked(page)
    const field = page.getByRole('textbox', { name: 'Message', exact: true })
    await field.fill('First')
    await field.press('End')
    await field.press('Enter')
    await field.pressSequentially('Second')
    await expect(field).toHaveValue('First\nSecond')
    expect(sends).toHaveLength(0)
    await page.getByRole('button', { name: 'Send message' }).tap()
    await expect(page.locator('.delivery')).toContainText('Delivery unknown')
    await expect(field).toBeFocused()
    expect(sends.map((send) => send.text)).toEqual(['First\nSecond'])
  })
  test('tapping Send keeps the active textarea through consecutive replies', async ({ page }) => {
    const sends = await linked(page)
    const field = page.getByRole('textbox', { name: 'Message', exact: true })
    await expect(field).not.toBeFocused()
    await field.tap()
    await field.evaluate((node) => {
      node.addEventListener('blur', () => node.setAttribute('data-blurred', 'true'))
    })
    await page.route('**/api/link/text', async (route) => {
      const input = route.request().postDataJSON()
      sends.push(input)
      await route.fulfill({
        json: { ...input, id: 'reply-' + sends.length, from: 'me', type: 'text', at: Date.now() },
      })
    })
    for (const text of ['First reply', 'Second reply']) {
      await page.keyboard.type(text)
      await page.getByRole('button', { name: 'Send message' }).tap()
      await expect(page.locator('.bubble').last()).toContainText(text)
      await expect(page.getByLabel('Record voice note')).toBeEnabled()
      await expect(field).toHaveValue('')
      await expect(field).toBeFocused()
      await expect(field).not.toHaveAttribute('data-blurred', 'true')
    }
    expect(sends.map((send) => send.text)).toEqual(['First reply', 'Second reply'])
  })
  test('mouse hover on a touch-capable device reveals all message controls', async ({ page }) => {
    await linked(page)
    const row = page.locator('.row.me')
    await row.hover()
    await expect(row.locator('.row-actions')).toHaveCSS('opacity', '1', { timeout: 1000 })
    await expect(row.locator('.row-actions button')).toHaveCount(3)
    await row.getByRole('button', { name: 'More message actions' }).click()
    await expect(page.getByRole('button', { name: 'Forward message' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Delete for everyone' })).toBeVisible()
  })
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

test('a quote finds an earlier page, highlights the original and returns to the reply', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 760 })
  await linked(page)
  const chatId = '101@lid'
  const line = {
    chatId,
    from: 'them',
    type: 'text',
    at: 1,
    id: 'earlier',
    text: '*Original*',
    originKeys: ['hint'],
  }
  let reads = 0
  await page.route('**/api/link/history', (route) => {
    reads++
    const older = route.request().postDataJSON().before
    return route.fulfill({
      json: {
        messages: older
          ? [line]
          : Array.from({ length: 24 }, (_, n) => ({
              ...line,
              originKeys: undefined,
              id: 'm' + n,
              at: n + 3,
              text: 'Line ' + n,
              ...(n === 23 ? { quote: { text: 'Original' }, replyKey: 'hint' } : {}),
            })),
        next: older ? null : '3:1',
        earlierUnavailable: !!older,
      },
    })
  })
  await page.getByRole('button', { name: 'Back to chats', exact: true }).first().click()
  await page.getByText('Alex', { exact: true }).first().click()
  await page.getByRole('button', { name: 'Go to original: Original' }).click()
  const focus = page.locator('[data-spotlight]')
  await expect(focus.locator('strong')).toHaveText('Original')
  await expect(focus).toBeInViewport()
  await page.getByRole('button', { name: 'Back to reply' }).click()
  await expect(focus).toContainText('Line 23')
  await expect(focus).toBeInViewport()
  expect(reads).toBe(2)
})
test('forward selection is capped, confirms groups and distinguishes uncertain outcomes', async ({
  page,
}) => {
  await linked(page)
  const requests: MessageAction[] = []
  await page.route('**/api/link/personal?**', (route) => {
    const group = route.request().url().includes('scope=Groups')
    const chats = Array.from({ length: 6 }, (_, i) => ({
      id: group ? 100 + i + '@g.us' : 300 + i + '@lid',
      name: (group ? 'Group ' : 'Friend ') + i,
      kind: group ? 'group' : 'personal',
      avatar: null,
      last: null,
    }))
    return route.fulfill({ json: { chats, next: null } })
  })
  await page.route('**/api/link/action', (route) => {
    requests.push(route.request().postDataJSON())
    if (requests.length === 2) return route.abort()
    if (requests.length === 3) return route.fulfill({ status: 403 })
    return route.fulfill({ json: { ok: true } })
  })
  const row = page.locator('.row.them')
  await row.hover()
  await row.getByLabel('More message actions').click()
  const modal = page.getByRole('dialog')
  const click = (name: string) => modal.getByRole('button', { name, exact: true }).click()
  await click('Forward message')
  for (let i = 0; i < 4; i++) await modal.getByText('Friend ' + i, { exact: true }).click()
  await click('Groups')
  await modal.getByText('Group 0', { exact: true }).click()
  await expect(modal.locator('.chat-row').nth(1)).toBeDisabled()
  await click('Review')
  await expect(modal.getByRole('button', { name: 'Forward', exact: true })).toBeDisabled()
  expect(requests).toHaveLength(0)
  await modal.getByRole('checkbox').check()
  await click('Forward')
  await expect(modal).toContainText('Check WhatsApp')
  await expect(modal).toContainText('Declined')
  expect(requests).toHaveLength(5)
  expect(new Set(requests.map((r) => r.operationId)).size).toBe(5)
  await click('Close')
  await expect(page.locator('.thread header')).toContainText('Alex')
})

test('a confirmed multi-forward closes the dialog and keeps the source open', async ({ page }) => {
  await linked(page)
  const sent: string[] = []
  await page.route('**/api/link/personal?**', (route) =>
    route.fulfill({
      json: {
        next: null,
        chats: ['Ada', 'Max'].map((name, i) => ({
          id: 500 + i + '@lid',
          kind: 'personal',
          avatar: null,
          last: null,
          name,
        })),
      },
    }),
  )
  await page.route('**/api/link/action', (route) => {
    sent.push(route.request().postDataJSON().destination)
    return route.fulfill({ json: { ok: true } })
  })
  const row = page.locator('.row.them')
  await row.hover()
  await row.getByLabel('More message actions').click()
  const modal = page.getByRole('dialog')
  for (const name of ['Forward message', 'Ada', 'Max', 'Review', 'Forward'])
    await modal.getByRole('button', { name, exact: true }).click()
  await expect(modal).toHaveCount(0)
  expect(sent).toEqual(['500@lid', '501@lid'])
  await expect(page.locator('.thread header')).toContainText('Alex')
})

test('full emoji search replaces selected text, restores the caret and sends one reaction', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 720 })
  await linked(page)
  const field = page.getByRole('textbox', { name: 'Message', exact: true })
  await field.fill('A word here')
  await field.evaluate((node: HTMLTextAreaElement) => node.setSelectionRange(2, 6))
  await page.getByLabel('Emoji', { exact: true }).click()
  await page.getByLabel('Search emoji').fill('waving hand')
  await page.getByLabel('Skin tone').selectOption('4')
  await page.getByRole('button', { name: 'waving hand 👋🏾', exact: true }).click()
  await expect(field).toHaveValue('A 👋🏾 here')
  await expect(field).toBeFocused()
  await expect
    .poll(() => field.evaluate((node: HTMLTextAreaElement) => node.selectionStart))
    .toBe(6)
  const reactions: string[] = []
  await page.route('**/api/link/reaction', (route) => {
    reactions.push(route.request().postDataJSON().reaction)
    return route.fulfill({ json: { ok: true } })
  })
  const row = page.locator('.row.them')
  await row.hover()
  await row.getByLabel('React to message').click()
  await page.getByRole('button', { name: 'More emoji' }).click()
  await page.getByLabel('Search emoji').fill('avocado')
  await page.getByRole('button', { name: 'avocado 🥑' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(reactions).toEqual(['🥑'])
})

test('motion is brief and reduced motion keeps instant feedback', async ({ page }) => {
  await linked(page)
  const toggle = page.getByLabel('Emoji', { exact: true })
  const palette = page.locator('.emojis')
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    await page.emulateMedia({ reducedMotion })
    await toggle.click()
    await expect(palette).toHaveCSS(
      'animation-name',
      reducedMotion === 'reduce' ? 'none' : 'panel-in',
    )
    await expect(page.locator('.row-actions').first()).toHaveCSS(
      'transition-duration',
      reducedMotion === 'reduce' ? '0s' : '0.1s',
    )
    await page.keyboard.press('Escape')
    await expect(palette).toHaveCount(0)
  }
})

test('incoming and sent formatting stays inline and never executes pasted markup', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 760 })
  await linked(page)
  const chatId = '101@lid'
  const text = '*hello* _both_ ~ways~ <img src=x onerror=alert(1)>'
  const incoming = { chatId, id: 'sample', from: 'them', at: 300, type: 'text', text }
  await page.route('**/api/link/history', (route) =>
    route.fulfill({ json: { messages: [incoming], next: null, earlierUnavailable: true } }),
  )
  let raw = ''
  await page.route('**/api/link/text', (route) => {
    const request = route.request().postDataJSON()
    raw = request.text
    return route.fulfill({
      json: { ...incoming, from: 'me', id: 'response', at: 400, operationId: request.operationId },
    })
  })
  await page.getByLabel('Back to chats').click()
  await page.getByText('Alex', { exact: true }).click()
  const field = page.getByRole('textbox', { name: 'Message', exact: true })
  await field.fill(text)
  await page.getByLabel('Send message', { exact: true }).click()
  await expect(page.locator('[data-bubble]')).toHaveCount(2)
  for (const row of ['.me', '.them']) {
    const bubble = page.locator('.row' + row + ' [data-bubble]')
    const bold = bubble.locator('strong')
    await expect(bold).toHaveText('hello')
    await expect(bold).toHaveCSS('display', 'inline')
    await expect(bubble.locator('em')).toHaveText('both')
    await expect(bubble.locator('s')).toHaveText('ways')
    await expect(bubble).toContainText('<img src=x onerror=alert(1)>')
    await expect(bubble.locator('img')).toHaveCount(0)
  }
  expect(raw).toBe(text)
})
