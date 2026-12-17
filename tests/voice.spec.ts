import { test, expect } from '@playwright/test'
import { prepareUpload } from '@sift/whatsapp-adapter'

for (const width of [390, 1366]) {
  test('records locally, previews and sends a voice note once at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 760 })
    await page.addInitScript(() => {
      let attempts = 0
      const tracks: MediaStreamTrack[] = []
      Object.defineProperty(window, 'testTracks', { value: tracks })
      navigator.mediaDevices.getUserMedia = async () => {
        if (!attempts++) throw new DOMException('denied', 'NotAllowedError')
        const context = new AudioContext()
        const source = context.createOscillator()
        const dest = context.createMediaStreamDestination()
        source.connect(dest)
        source.start()
        tracks.push(...dest.stream.getTracks())
        return dest.stream
      }
    })
    const chatId = '101@lid'
    const chat = { id: chatId, kind: 'personal', name: 'Taylor', avatar: null, last: null }
    const uploads: string[] = []
    await page.route('http://127.0.0.1:3199/', async (route) => {
      const response = await route.fetch()
      await route.fulfill({
        response,
        body: (await response.text()).replace('<html ', '<html data-pairing="true" '),
      })
    })
    await page.route('**/api/**', async (route) => {
      const req = route.request()
      const path = new URL(req.url()).pathname.split('/').at(-1)!
      if (path === 'attachment') {
        const data = await new Response(new Uint8Array(req.postDataBuffer()!), {
          headers: { 'content-type': req.headers()['content-type'] },
        }).formData()
        const meta = JSON.parse(String(data.get('meta')))
        const upload = await prepareUpload(meta, data.get('file') as Blob)
        uploads.push(upload?.method ?? 'invalid')
        expect(meta).toMatchObject({ voice: true, chatId, caption: '' })
        return route.fulfill({
          json: {
            chatId,
            id: 'true_101@lid_VOICE',
            operationId: meta.operationId,
            at: 2000,
            type: 'attachment',
            text: 'Voice note',
            voice: true,
            from: 'me',
            delivery: 'sent',
          },
        })
      }
      const routes: Record<string, unknown> = {
        owner: { signedIn: true, setup: false },
        session: { state: 'connected' },
        personal: { chats: [chat], next: null },
        history: { messages: [], next: null, earlierUnavailable: false },
      }
      if (!routes[path]) return route.abort()
      await route.fulfill({ json: routes[path] })
    })
    await page.goto('/')
    await page.getByText('Open personal chats').click()
    await page.getByText('Taylor', { exact: true }).click()
    const mic = page.getByRole('button', { name: 'Record voice note' })
    const modal = page.getByRole('dialog')
    const end = modal.getByRole('button', { name: 'Stop', exact: true })
    const tracks = () =>
      page.evaluate(() =>
        (window as Window & typeof globalThis & { testTracks: MediaStreamTrack[] }).testTracks.map(
          (t) => t.readyState,
        ),
      )
    await expect(mic).toHaveCount(0)
    await page.getByRole('button', { name: 'Enable replies' }).click()
    const draft = page.getByLabel('Message', { exact: true })
    await draft.fill('Draft')
    await expect(mic).toHaveCount(0)
    await draft.fill('')
    await mic.click()
    await expect(modal.getByRole('alert')).toContainText('denied')
    await page.keyboard.press('Escape')
    await mic.click()
    await expect(end).toBeVisible()
    await expect.poll(tracks).toEqual(['live'])
    await modal.getByRole('button', { name: 'Discard' }).click()
    await expect.poll(tracks).toEqual(['ended'])
    await mic.click()
    await expect(modal.getByText(/^0:[0-5][1-9]$/)).toBeVisible()
    await end.click()
    const preview = modal.locator('audio')
    await expect(preview).toBeVisible()
    await expect.poll(tracks).toEqual(['ended', 'ended'])
    await preview.evaluate((audio: HTMLAudioElement) => audio.play())
    expect(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    expect(uploads).toEqual([])
    await page.context().setOffline(true)
    await expect(modal.getByRole('button', { name: 'Send', exact: true })).toBeDisabled()
    await page.context().setOffline(false)
    await modal.getByRole('button', { name: 'Send', exact: true }).click()
    await expect(page.locator('.bubble')).toContainText('Voice note')
    expect(uploads).toEqual(['sendVoice'])
    await expect(mic).toBeEnabled()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await mic.click()
    await expect(end).toBeVisible()
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await expect.poll(tracks).toEqual(['ended', 'ended', 'ended'])
    await expect(modal).toHaveCount(0)
    await expect(page.getByText('Open personal chats')).toBeVisible()
    expect(uploads).toEqual(['sendVoice'])
  })
}
