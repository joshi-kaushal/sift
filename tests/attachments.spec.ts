import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'
import { silentMp3 } from './audioFixture.js'

for (const width of [390, 1366]) {
  test('reviews, sends and opens attachments on demand at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 })
    await page.route('http://127.0.0.1:3199/', async (route) => {
      const response = await route.fetch()
      await route.fulfill({
        response,
        body: (await response.text()).replace('<html ', '<html data-pairing="true" '),
      })
    })
    const chatId = '101@lid'
    const doc = {
      id: 'false_101@lid_DOC',
      chatId,
      type: 'attachment',
      from: 'them',
      text: 'Document · Notes',
      at: 1000,
      file: { name: 'notes.txt', size: 5, mime: 'text/plain' },
    }
    const uploads: string[] = []
    const bytes = silentMp3()
    const audio = {
      ...doc,
      id: 'true_101@lid_AUDIO',
      from: 'me',
      text: 'Audio · song.mp3',
      file: { name: 'song.mp3', size: bytes.length, mime: 'audio/mpeg' },
    }
    let downloads = 0
    await page.route('**/api/**', async (route) => {
      const req = route.request()
      const path = new URL(req.url()).pathname.split('/').at(-1)!
      if (path === 'attachment') {
        const body = req.postDataBuffer()!.toString('latin1')
        const info = JSON.parse(body.split('\r\n\r\n')[1].split('\r\n')[0])
        uploads.push(info.name)
        expect(info.chatId).toBe(chatId)
        if (uploads.length === 2) return route.abort()
        expect(info.caption).toBe('Look here')
        return route.fulfill({
          json: {
            chatId,
            id: 'true_101@lid_PIC',
            from: 'me',
            text: 'Photo · Look here',
            operationId: info.operationId,
            type: 'attachment',
            at: 2000,
            delivery: 'sent',
          },
        })
      }
      if (path === 'file') {
        downloads++
        if (req.postDataJSON().messageId === audio.id)
          return route.fulfill({ body: bytes, contentType: audio.file.mime })
        expect(req.postDataJSON()).toEqual({ chatId, messageId: doc.id })
        return route.fulfill({ body: 'Notes', contentType: 'text/plain' })
      }
      const routes: Record<string, unknown> = {
        owner: { signedIn: true, setup: false },
        session: { state: 'connected' },
        personal: {
          chats: [{ id: chatId, kind: 'personal', name: 'Taylor', avatar: null, last: doc }],
          next: null,
        },
        history: {
          messages: width > 760 ? [audio, doc] : [doc],
          next: null,
          earlierUnavailable: true,
        },
      }
      if (!routes[path]) return route.abort()
      await route.fulfill({ json: routes[path] })
    })
    await page.goto('/')
    await page.getByText('Open personal chats').click()
    await page.getByText('Taylor', { exact: true }).click()
    const attach = page.getByRole('button', { name: 'Attach file' })
    await expect(attach).toBeEnabled()
    const documentButton = page.getByRole('button', { name: /notes.txt/ })
    await expect(documentButton).toBeVisible()
    expect(downloads).toBe(0)
    await documentButton.click()
    const modal = page.getByRole('dialog')
    const download = modal.getByRole('link', { name: 'Download' })
    await expect(download).toHaveAttribute('download', 'notes.txt')
    const src = await download.getAttribute('href')
    await page.keyboard.press('Escape')
    await expect
      .poll(() =>
        page.evaluate(
          async (url) =>
            fetch(url!).then(
              () => true,
              () => false,
            ),
          src,
        ),
      )
      .toBe(false)
    expect(downloads).toBe(1)
    if (width > 760) {
      await page.getByRole('button', { name: /song\.mp3/ }).click()
      const player = modal.locator('audio')
      await expect(download).toHaveAttribute('download', 'song.mp3')
      await expect
        .poll(() => player.evaluate((el: HTMLAudioElement) => el.readyState))
        .toBeGreaterThanOrEqual(2)
      await player.evaluate(async (el: HTMLAudioElement) => {
        el.muted = true
        await el.play()
      })
      await expect
        .poll(() => player.evaluate((el: HTMLAudioElement) => el.currentTime))
        .toBeGreaterThan(0)
      await page.keyboard.press('Escape')
      expect(downloads).toBe(2)
    }
    const draft = page.getByRole('textbox', { name: 'Message', exact: true })
    await draft.fill('Keep this draft')
    const input = page.locator('input[type=file]')
    await input.setInputFiles({
      name: 'unsupported.exe',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('test'),
    })
    await expect(page.getByRole('alert')).toContainText('supported')
    await page.keyboard.press('Escape')
    await draft.evaluate((el) => {
      const transfer = new DataTransfer()
      transfer.items.add(new File(['sample'], 'paste.txt', { type: 'text/plain' }))
      el.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }),
      )
    })
    await expect(modal).toContainText('paste.txt')
    await modal.getByRole('button', { name: 'Cancel' }).click()
    await expect(draft).toHaveValue('Keep this draft')
    const chooser = page.waitForEvent('filechooser')
    await attach.click()
    await (await chooser).setFiles(resolve('apps/web/public/beach.jpg'))
    await expect(modal).toContainText('Send to Taylor')
    await expect(modal.getByRole('img')).toBeVisible()
    expect(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await modal.getByLabel('Caption').fill('Look here')
    expect(uploads).toEqual([])
    await modal.getByRole('button', { name: 'Send', exact: true }).click()
    await expect(page.locator('.bubble').last()).toContainText('Photo · Look here')
    await expect(page.locator('.bubble').last().getByRole('img', { name: 'Sent' })).toBeVisible()
    await expect(attach).toBeEnabled()
    await expect(draft).toHaveValue('Keep this draft')
    await draft.evaluate((el) => {
      const transfer = new DataTransfer()
      const data = new Uint8Array(44 + 1600)
      const header =
        '524946466406000057415645666d74201000000001000100401f0000803e0000020010006461746140060000'
      data.set(header.match(/../g)!.map((value) => parseInt(value, 16)))
      transfer.items.add(new File([data], 'recording.wav', { type: 'audio/wav' }))
      el.dispatchEvent(
        new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }),
      )
    })
    await expect(modal).toContainText('recording.wav')
    await expect
      .poll(() => modal.locator('audio').evaluate((el: HTMLAudioElement) => el.readyState))
      .toBeGreaterThan(0)
    await modal.getByRole('button', { name: 'Send', exact: true }).click()
    await expect(page.locator('.delivery')).toContainText('Delivery unknown')
    await expect(page.getByRole('button', { name: 'Resend' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Dismiss' }).click()
    await expect(attach).toBeEnabled()
    expect(uploads).toEqual(['beach.jpg', 'recording.wav'])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  })
}
