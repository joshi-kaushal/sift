import { test, expect } from '@playwright/test'

test('connected device actions share a row and the chat list has no account footer', async ({
  page,
}) => {
  await page.route('http://127.0.0.1:3199/', async (route) => {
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
  await expect(page.getByRole('heading', { name: 'WhatsApp connected' })).toBeVisible()
  await expect(page.locator('.pair-card')).not.toContainText(/spare|test device|local access/i)
  const footer = page.locator('.pair-footer')
  await expect(footer.getByRole('button')).toHaveText(['Sign out', 'Install Sift', 'Unlink device'])
  for (const width of [320, 375, 390, 1366, 874]) {
    await page.setViewportSize({ width, height: width === 874 ? 1079 : 740 })
    const tops = await footer
      .getByRole('button')
      .evaluateAll((nodes) => nodes.map((el) => el.getBoundingClientRect().top))
    expect(new Set(tops).size).toBe(1)
    expect(await footer.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
  await footer.getByRole('button', { name: 'Install Sift' }).click()
  await expect(page.getByRole('dialog', { name: 'Install Sift' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByText('Open personal chats').click()
  for (const name of ['Personal', 'Groups', 'All']) {
    await page.getByRole('button', { name, exact: true }).click()
    await expect(page.locator('.welcome')).toHaveText('Select a chat')
    await expect(page.locator('.sidebar .foot')).toHaveCount(0)
  }
})

test('an older linked window offers a manual reload after a server update', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 })
  let launches = 0
  await page.context().route('http://127.0.0.1:3199/', async (route) => {
    const response = await route.fetch()
    const build = ++launches === 1 ? 'old' : 'new'
    await route.fulfill({
      response,
      body: (await response.text()).replace(
        '<html ',
        '<html data-pairing="true" data-build="' + build + '" ',
      ),
    })
  })
  let restarted = false
  await page.route('**/api/link/owner', (route) =>
    route.fulfill({
      headers: { 'X-Sift-Build': restarted ? 'new' : 'old' },
      json: { setup: false, signedIn: !restarted },
    }),
  )
  await page.route('**/api/link/session', (route) =>
    restarted
      ? route.fulfill({ status: 401 })
      : route.fulfill({ headers: { 'X-Sift-Build': 'old' }, json: { state: 'connected' } }),
  )
  await page.clock.install()
  await page.goto('/')
  const reload = page.getByRole('button', { name: 'Reload Sift' })
  await expect(page.getByText('Open personal chats')).toBeVisible()
  await expect(reload).toHaveCount(0)
  restarted = true
  await page.clock.fastForward(4000)
  await expect(reload).toBeVisible()
  await expect(page.getByText('Welcome back')).toBeVisible()
  expect(launches).toBe(1)
  await reload.click()
  await expect(page.locator('html')).toHaveAttribute('data-build', 'new')
  await expect(page.getByText('Welcome back')).toBeVisible()
  await expect(reload).toHaveCount(0)
})

async function stubLinked(page: import('@playwright/test').Page) {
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
            last: null,
          },
        ],
        next: null,
      },
    }
    const json = data[new URL(route.request().url()).pathname]
    return json ? route.fulfill({ json }) : route.abort()
  })
}

test('Chrome reads the standalone manifest and decodes the launcher icons', async ({ page }) => {
  await stubLinked(page)
  await page.goto('/')
  const client = await page.context().newCDPSession(page)
  const manifest = await client.send('Page.getAppManifest')
  expect(manifest.errors).toEqual([])
  expect(manifest.url).toMatch(/\/manifest\.webmanifest$/)
  expect(JSON.parse(manifest.data!)).toMatchObject({
    name: 'Sift',
    id: '/',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    icons: [{ sizes: '192x192' }, { sizes: '512x512' }, { sizes: '512x512', purpose: 'maskable' }],
  })
  const sizes = await page.evaluate(async () => {
    const { icons } = await (await fetch('/manifest.webmanifest')).json()
    const touch = document.querySelector<HTMLLinkElement>('link[rel=apple-touch-icon]')!
    return Promise.all(
      [...icons, { src: touch.href }].map(async ({ src }) => {
        const img = new Image()
        img.src = src
        await img.decode()
        return [img.naturalWidth, img.naturalHeight]
      }),
    )
  })
  expect(sizes).toEqual([
    [192, 192],
    [512, 512],
    [512, 512],
    [180, 180],
  ])
})

test('offline launch shows only a retry page, with no cached inbox or API fallback', async ({
  page,
  context,
}) => {
  await stubLinked(page)
  await page.goto('/')
  await page.getByText('Open personal chats').click()
  await expect(page.getByText('Taylor').first()).toBeVisible()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.reload()
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  await page.getByText('Open personal chats').click()
  await expect(page.getByText('Taylor').first()).toBeVisible()
  expect(await page.evaluate(() => caches.keys())).toEqual([])
  await context.setOffline(true)
  const response = await page.goto('/')
  expect(response?.status()).toBe(503)
  expect(response?.headers()['cache-control']).toBe('no-store')
  await expect(page.getByRole('heading', { name: 'Can’t reach Sift' })).toBeVisible()
  await expect(page.getByText('Taylor')).toHaveCount(0)
  expect(
    await page.evaluate(() =>
      fetch('/api/chats').then(
        () => true,
        () => false,
      ),
    ),
  ).toBe(false)
  await context.setOffline(false)
  await page.getByRole('link', { name: 'Try again' }).click()
  await page.getByText('Open personal chats').click()
  await expect(page.getByText('Taylor').first()).toBeVisible()
})

test('install prompt waits for a click and manual steps remain available', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 })
  await stubLinked(page)
  await page.goto('/')
  await page.getByText('Open personal chats').click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true })
    Object.assign(event, {
      prompt: async () => {
        document.body.dataset.prompted = 'yes'
        return { outcome: 'dismissed' }
      },
    })
    window.dispatchEvent(event)
  })
  const install = page.getByRole('button', { name: 'Install Sift' })
  await expect(install).toBeVisible()
  await expect(page.locator('body')).not.toHaveAttribute('data-prompted', 'yes')
  await install.click()
  await expect(page.locator('body')).toHaveAttribute('data-prompted', 'yes')
  await install.click()
  const guide = page.getByRole('dialog', { name: 'Install Sift' })
  await expect(guide).toContainText('Add to Home Screen')
  await expect(guide).toContainText('Android')
  expect(await guide.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await page.keyboard.press('Escape')
  await expect(install).toBeFocused()
  await page.evaluate(() => {
    window.dispatchEvent(new Event('appinstalled'))
  })
  await expect(install).toHaveCount(0)
})

test('standalone launch hides install prompts', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }))
  await stubLinked(page)
  await page.goto('/')
  await page.getByText('Open personal chats').click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Install Sift' })).toHaveCount(0)
})
