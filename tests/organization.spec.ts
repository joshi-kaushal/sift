import { test, expect } from '@playwright/test'
import type { ChatPreferences, OrganizeRequest } from '@sift/shared'

for (const width of [390, 1366]) {
  test('organize without opening, reading or losing a chat at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.route('http://127.0.0.1:3199/', async (route) => {
      const response = await route.fetch()
      await route.fulfill({
        response,
        body: (await response.text()).replace('<html ', '<html data-pairing="true" '),
      })
    })
    const id = '123@lid'
    const preferences: ChatPreferences = { muted: false, archived: false, pinned: false }
    const counts = () => ({ personal: preferences.muted || preferences.archived ? 0 : 1, group: 0 })
    const calls: string[] = []
    let revision = 0
    let reject = false
    await page.route('**/api/**', async (route) => {
      const req = route.request()
      const url = new URL(req.url())
      const method = url.pathname.split('/').at(-1)!
      calls.push(method)
      if (method === 'owner') return route.fulfill({ json: { setup: false, signedIn: true } })
      if (method === 'session') return route.fulfill({ json: { state: 'connected' } })
      if (method === 'contacts')
        return route.fulfill({ json: { contacts: [{ id, name: 'Sasha Lee' }], next: null } })
      if (method === 'contact') return route.fulfill({ json: { id, preferences } })
      if (method === 'history')
        return route.fulfill({ json: { messages: [], next: null, earlierUnavailable: true } })
      if (method === 'text')
        return route.fulfill({
          json: {
            ...req.postDataJSON(),
            id: 'true_123@lid_SENT',
            type: 'text',
            from: 'me',
            at: 1700000001000,
          },
        })
      if (method === 'personal') {
        const archived = url.searchParams.get('archived') === 'true'
        const chat = {
          id,
          name: 'Sasha Lee',
          kind: 'personal',
          avatar: null,
          newInSift: 4,
          preferences,
          last: null,
        }
        const recent = {
          id: '456@lid',
          name: 'Alex Park',
          kind: 'personal',
          avatar: null,
          last: {
            id: 'recent',
            chatId: '456@lid',
            at: 1700000000000,
            from: 'them',
            type: 'text',
            text: 'Recent',
          },
        }
        const chats =
          url.searchParams.get('scope') === 'Groups'
            ? []
            : [...(!archived ? [recent] : []), ...(archived === preferences.archived ? [chat] : [])]
        return route.fulfill({
          json: { chats, next: null, counts: counts(), organizationRevision: revision },
        })
      }
      if (method === 'organize') {
        const input = req.postDataJSON() as OrganizeRequest
        expect(input.chatId).toBe(id)
        if (reject) return route.fulfill({ status: 502 })
        preferences[input.setting] = input.enabled
        if (preferences.archived) preferences.pinned = false
        revision++
        return route.fulfill({ json: { preferences, counts: counts() } })
      }
      return route.abort()
    })
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const action = async (name: string) => {
      await button('Organize Sasha Lee').click()
      await expect(page.getByText('Changes apply only in Sift.')).toBeVisible()
      await page.getByRole('button', { name: new RegExp('^' + name) }).click()
      if (!reject) await expect(page.getByRole('dialog')).toHaveCount(0)
    }
    const rows = page.locator('.chat-row')
    const badge = button('Personal').locator('.tab-count')
    await page.goto('/')
    await page.getByText('Open personal chats').click()
    await expect(rows.first()).toContainText('Alex Park')
    await expect(badge).toHaveText('1')
    await action('Pin chat')
    await expect(rows.first()).toContainText('Sasha Lee')
    await action('Mute chat')
    await expect(badge).toHaveCount(0)
    await expect(rows.first().locator('.quiet-count')).toHaveText('4 new')
    await page.reload()
    await page.getByText('Open personal chats').click()
    await expect(rows.first()).toContainText('Sasha Lee')
    await expect(rows.first().getByLabel('Muted')).toBeVisible()
    await action('Archive chat')
    await expect(rows).toHaveCount(1)
    await button('Archived chats').click()
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText('Sasha Lee')
    await button('Groups').click()
    await expect(page.getByText('No archived chats in this view')).toBeVisible()
    await button('Personal').click()
    await action('Unarchive chat')
    await button('Back to inbox').click()
    await expect(rows.last()).toContainText('Sasha Lee')
    reject = true
    await action('Unmute chat')
    await expect(page.getByRole('alert')).toContainText('Refresh chats')
    await button('Close').click()
    await expect(badge).toHaveCount(0)
    reject = false
    await action('Unmute chat')
    await expect(badge).toHaveText('1')
    expect(
      calls.filter((method) => ['history', 'viewed', 'text', 'reaction'].includes(method)),
    ).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await action('Archive chat')
    await button('New chat').click()
    await page.getByRole('dialog').getByText('Sasha Lee').click()
    await page.getByRole('textbox', { name: 'Message', exact: true }).fill('Fictional reply')
    await button('Send message').click()
    await expect(page.locator('.bubble')).toContainText('Fictional reply')
    if (width < 760) await button('Back to chats').click()
    await expect(page.getByText('Archived in Sift')).toBeVisible()
    await button('Back to inbox').click()
    await expect(rows.first()).toContainText('Alex Park')
    await expect(rows).toHaveCount(1)
  })
}
