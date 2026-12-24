// Render the vector mark into launcher sizes. Run from the project root.
import { chromium } from 'playwright'
import { readFile, writeFile } from 'node:fs/promises'
import process from 'node:process'
const svg = await readFile('apps/web/public/sift.svg', 'utf8')
await writeFile('site/sift.svg', svg)
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL })
try {
  const page = await browser.newPage()
  for (const demo of [false, true]) {
    const folder = demo ? 'site/public/demo' : 'apps/web/public'
    for (const [name, size] of [
      ['sift-192', 192],
      ['sift-512', 512],
      ['sift-maskable', 512],
      ['apple-touch-icon', 180],
    ]) {
      const mark = svg.replace('#ed5b28', demo ? '#ff7540' : '#ed5b28')
      const fraction = name === 'sift-maskable' ? 0.69 : 0.81
      await page.setViewportSize({ width: size, height: size })
      await page.setContent(
        `<style>body{margin:0;display:grid;place-items:center;background:${demo ? '#1e2623' : '#fcf9f2'}}svg{width:${fraction * 100}%}</style>${mark}`,
      )
      await page.screenshot({ path: folder + '/' + name + '.png' })
    }
  }
} finally {
  await browser.close()
}
