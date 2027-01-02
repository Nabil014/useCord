// Draws the app's icons into public/icons, with Chrome. Only needed to change them: node scripts/icons.ts
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const mark = (color: string) => `<path d="M14 14v10a10 10 0 0 0 20 0v-3" fill="none" stroke="${color}" stroke-width="6" stroke-linecap="round"/><circle cx="34" cy="13.5" r="3.6" fill="${color}"/>`
const svg = (inside: string, view = '0 0 48 48') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" style="display:block;width:100vw">${inside}</svg>`
const icons = {
  192: [192, svg(`<rect width="48" height="48" rx="11" fill="#5ee6a8"/>${mark('#06291e')}`)],
  512: [512, svg(`<rect width="48" height="48" rx="11" fill="#5ee6a8"/>${mark('#06291e')}`)],
  // Phones cut these two to their own shape, so the color reaches the edges.
  maskable: [512, svg(`<rect x="-6" y="-6" width="60" height="60" fill="#5ee6a8"/>${mark('#06291e')}`, '-6 -6 60 60')],
  apple: [180, svg(`<rect width="48" height="48" fill="#5ee6a8"/>${mark('#06291e')}`)],
  badge: [96, svg(mark('#fff'), '8 7 32 32')], // Android only uses its outline.
} as const

const dir = new URL('../public/icons/', import.meta.url)
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
for (const [name, [size, image]] of Object.entries(icons)) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>body{margin:0}</style>${image}`)
  await page.screenshot({ path: new URL(name + '.png', dir).pathname, omitBackground: true })
}
await browser.close()
