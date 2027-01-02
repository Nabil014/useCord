// What several browser tests do: writing, calls, phones, and the data a test starts from.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { BrowserContextOptions, Page } from 'playwright-core'
import type { Me } from '../../shared/schema.ts'
import { problems } from './a11y.ts'
import { shots, type Stage } from './browser.ts'

export const write = async (page: Page, text: string) => {
  await page.getByLabel('Mensaje', { exact: true }).fill(text)
  await page.getByLabel('Mensaje', { exact: true }).press('Enter')
}
export const open = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).click()
/** Something from the menu beside the team's name. */
export const fromTeamMenu = async (p: Page, item: string) => {
  await p.getByRole('button', { name: 'Opciones del equipo' }).click()
  await p.getByRole('menuitem', { name: item, exact: true }).click()
}
/** Opens your private messages. */
export const messages = (p: Page) => p.getByRole('navigation', { name: 'Canales' }).getByRole('button', { name: /^Mensajes/ }).click()
export const hang = (p: Page) => p.getByRole('main').getByRole('button', { name: 'Salir', exact: true }).click()

/** Waits for a sound, and forgets what the person had heard until then. */
export const heard = async (page: Page, name: string) => {
  await page.waitForFunction((n) => (window as unknown as { sounds: string[] }).sounds.includes(n), name)
  await page.evaluate(() => { (window as unknown as { sounds: string[] }).sounds.length = 0 })
}

/** The soundboard, and opening it if it is closed. */
export const board = (page: Page) => page.getByRole('region', { name: 'Panel de sonidos' })
export const openBoard = async (page: Page) => {
  if (!(await board(page).isVisible())) {
    await page.getByRole('main').getByRole('button', { name: 'Herramientas' }).click()
    await page.getByRole('menuitem', { name: 'Sonidos' }).click()
  }
  await board(page).waitFor()
}

export const turnCameraOn = async (page: Page) => {
  await page.getByRole('main').getByRole('button', { name: 'Encender cámara' }).click()
  await page.getByRole('button', { name: 'Activar cámara' }).click()
}

/** A picture with two colors: red, and blue on the right. */
export const picture = async (page: Page) => Buffer.from(await page.evaluate(() => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 400, height: 200 })
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = 'red'
  ctx.fillRect(0, 0, 400, 200)
  ctx.fillStyle = 'blue'
  ctx.fillRect(300, 0, 100, 200)
  return canvas.toDataURL().split(',')[1]!
}), 'base64')

/** The API as that person, for what a test needs but doesn't check. Fails if the server refuses. */
export const api = async <T = unknown>(t: Stage, page: Page, method: string, path: string, data?: unknown): Promise<T> => {
  const response = await page.request.fetch(`${t.base}/api${path}`, { method, data })
  if (!response.ok()) throw new Error(`${method} ${path}: ${response.status()} ${await response.text()}`)
  return await response.json() as T
}
export const channelId = async (t: Stage, page: Page, name: string) => {
  const me = await api<Me>(t, page, 'GET', '/me')
  return me.channels.find((c) => c.name === name)!.id
}

/** A profile with everything on, in the colors that are hardest to read over. */
export const dress = async (t: Stage, page: Page, name: string) => {
  const banner = await readFile('public/banners/neon.webp')
  for (const path of ['/me/avatar', '/me/banner']) {
    await page.request.put(t.base + '/api' + path, { data: banner, headers: { 'content-type': 'image/webp' } })
  }
  await api(t, page, 'PUT', '/me/colors', { color: '#ffffff', accent: '#ff3d8b' })
  await api(t, page, 'PUT', '/me/look', { lettering: 'gothic', frame: 'orbit' })
  await api(t, page, 'PATCH', '/me', { name, status: 'Con un cliente', availability: 'busy' })
}

/** Waits for what is sliding or fading to stop. What was just opened starts moving a frame later. */
export const settled = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))).then(() => Promise.allSettled(document.getAnimations().filter((a) => a instanceof CSSTransition).map((a) => a.finished))).then(() => {}))

/** A phone. `check` notes what is wrong on each screen in `review`, to see it all at the end. */
export const phone = async (t: Stage, who: string, options: BrowserContextOptions = {}) => {
  const context = await t.browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, ...options })
  const page = await context.newPage()
  page.setDefaultTimeout(15_000)
  page.on('pageerror', (e) => t.errors.push(`${who}: ${e.message}`))
  page.on('dialog', (d) => d.accept())
  const review: string[] = []
  const check = async (where: string) => {
    await settled(page)
    for (const p of await problems(page, { touch: true })) review.push(`${where}: ${p}`)
    if (shots) await page.screenshot({ path: join(shots, `movil-${where}.png`) })
  }
  return { context, page, review, check }
}

/** What is open on `page` has nothing to fix, as wide as it is and on the narrowest phone. */
export async function reviewed(page: Page, name: string) {
  const size = page.viewportSize()!, bad: string[] = []
  for (const [label, next] of [[name, size], [`${name}-320`, { width: 320, height: 640 }]] as const) {
    await page.setViewportSize(next)
    await settled(page) // The menu slides away on a narrow screen.
    for (const p of await problems(page)) bad.push(`${label}: ${p}`)
    if (shots) await page.screenshot({ path: join(shots, `${label}.png`) })
  }
  await page.setViewportSize(size)
  assert.deepEqual(bad, [])
}

/** «Personas», and wanting to talk to someone from it. */
export const people = (p: Page) => p.getByRole('navigation', { name: 'Canales' }).getByRole('button', { name: 'Personas', exact: true }).click()
export const talk = async (p: Page, name: string, why: string, way?: string) => {
  await people(p)
  await p.getByRole('main').getByRole('button', { name: new RegExp(`^(Hablar con|Dejar aviso a) ${name}$`) }).click()
  const dialog = p.getByRole('dialog', { name: `Hablar con ${name}` })
  await dialog.getByLabel('¿Para qué?').fill(why)
  if (way) await dialog.getByRole('button', { name: way, exact: true }).first().click()
  return dialog
}
export const mic = (p: Page, name: 'Silenciar' | 'Activar micro') => p.getByRole('main').getByRole('button', { name, exact: true }).waitFor()
