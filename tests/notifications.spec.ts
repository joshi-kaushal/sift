import { test, expect } from '@playwright/test'
import { generateVAPIDKeys } from 'web-push'

for (const width of [390, 1366]) {
  test(
    'notification controls ask only on opt-in, handle denial and clear previews at ' + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 730 })
      await page.addInitScript(() => {
        let permission: NotificationPermission = 'default'
        Object.defineProperty(Notification, 'permission', { get: () => permission })
        Notification.requestPermission = async () => {
          document.documentElement.dataset.asked = 'yes'
          permission = document.documentElement.dataset.allow ? 'granted' : 'denied'
          return permission
        }
        window.addEventListener('retry-permission', () => {
          permission = 'default'
        })
        Object.defineProperty(PushManager.prototype, 'getSubscription', { value: async () => null })
        Object.defineProperty(PushManager.prototype, 'subscribe', {
          value: async (options: PushSubscriptionOptionsInit) => {
            if (!options.userVisibleOnly || !(options.applicationServerKey instanceof Uint8Array))
              throw Error()
            return {
              toJSON: () => ({
                endpoint: 'https://fcm.googleapis.com/fcm/send/fictional',
                keys: { auth: 'mock', p256dh: 'mock' },
              }),
            }
          },
        })
      })
      await page.route('http://127.0.0.1:3199/', async (route) => {
        const response = await route.fetch()
        await route.fulfill({
          response,
          body: (await response.text()).replace('<html ', '<html data-pairing="true" '),
        })
      })
      const config = {
        personal: false,
        group: false,
        preview: false,
        failed: false,
        publicKey: generateVAPIDKeys().publicKey,
      }
      let posts = 0
      await page.route('**/api/**', (route) => {
        const path = new URL(route.request().url()).pathname
        if (path.endsWith('/notifications')) {
          if (route.request().method() === 'POST') {
            const { subscription, ...changes } = route.request().postDataJSON()
            expect(!!subscription).toBe(changes.personal || changes.group)
            Object.assign(config, changes)
            posts++
          }
          return route.fulfill({ json: config })
        }
        const routes: Record<string, unknown> = {
          '/api/link/owner': { setup: false, signedIn: true },
          '/api/link/session': { state: 'connected' },
          '/api/link/personal': { chats: [], next: null },
        }
        return routes[path] ? route.fulfill({ json: routes[path] }) : route.abort()
      })
      await page.goto('/')
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready
      })
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      await button('Open personal chats').click()
      await button('Settings').click()
      await button('Notifications').click()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toContainText('WhatsApp mutes don’t sync')
      const personal = page.getByRole('switch', { name: 'Personal chats' })
      const group = page.getByRole('switch', { name: 'Group chats' })
      const preview = page.getByRole('switch', { name: 'Show message previews' })
      await expect(personal).not.toBeChecked()
      await expect(group).not.toBeChecked()
      await expect(preview).toBeDisabled()
      expect(await page.locator('html').getAttribute('data-asked')).toBeNull()
      await personal.click()
      await expect(dialog).toContainText('Notifications are blocked')
      expect(posts).toBe(0)
      await page.evaluate(() => {
        document.documentElement.dataset.allow = 'yes'
        window.dispatchEvent(new Event('retry-permission'))
      })
      await personal.click()
      await expect(personal).toBeChecked()
      await expect(preview).not.toBeChecked()
      await expect(group).not.toBeChecked()
      await preview.click()
      await expect(preview).toBeChecked()
      await group.click()
      await expect(group).toBeChecked()
      await personal.click()
      await expect(personal).not.toBeChecked()
      await group.click()
      await expect(preview).not.toBeChecked()
      await expect(preview).toBeDisabled()
      expect(posts).toBe(5)
      expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await button('Back to settings').click()
      await expect(button('Known issues')).toBeVisible()
    },
  )
}

test('the real service worker displays a silent alert without a conversation URL', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  const worker = context.serviceWorkers()[0]
  const notice = await worker.evaluate(async () => {
    const scope = self as unknown as {
      registration: ServiceWorkerRegistration
      PushEvent: new (type: string, init: { data: string }) => Event
    }
    let result: unknown
    scope.registration.showNotification = async (title, options) => {
      result = { title, options }
    }
    self.dispatchEvent(
      new scope.PushEvent('push', {
        data: JSON.stringify({ kind: 'personal', title: 'Sift', body: 'New personal message' }),
      }),
    )
    return result
  })
  expect(notice).toEqual({
    title: 'Sift',
    options: {
      icon: '/sift-192.png',
      silent: true,
      tag: 'sift-personal',
      body: 'New personal message',
    },
  })
})
