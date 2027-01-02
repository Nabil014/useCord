// Shared by the browser tests: a throwaway server, Chrome, and people who sign up through the real UI.
// Needs Google Chrome and `npm run livekit`.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Page } from 'playwright-core'
import { createApp, type Options } from '../../server/app.ts'

const env = process.env as Record<string, string>
export const shots = env.SHOTS
export const step = (s: string) => console.log('ok ', s)

/** People come in to «Mi día»; most tests start from the first channel. */
export async function toGeneral(page: Page) {
  await page.getByRole('heading', { name: 'Mi día' }).waitFor()
  const menu = page.getByRole('button', { name: 'Canales', exact: true })
  if (await menu.isVisible()) await menu.click()
  await page.getByRole('navigation', { name: 'Canales' }).getByRole('button', { name: 'general', exact: true }).click()
  await page.getByLabel('Mensaje', { exact: true }).waitFor()
}

/** In the room, with the microphone on: if there is someone in it, it starts off. */
export const enterRoom = async (page: Page) => {
  await page.getByRole('button', { name: /Sala principal/ }).first().click()
  await page.getByRole('main').getByRole('button', { name: 'Entrar', exact: true }).click()
  const main = page.getByRole('main'), on = main.getByRole('button', { name: 'Silenciar', exact: true }), off = main.getByRole('button', { name: 'Activar micro', exact: true })
  await on.or(off).and(page.locator(':enabled')).waitFor()
  if (await off.isVisible()) await off.click()
  await on.waitFor()
}

export async function start(args: string[] = [], options: Partial<Options> = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'usecord-e2e-'))
  const app = await createApp({ ...options, dataDir: dir, livekit: {
    url: env.LIVEKIT_URL!, internalUrl: env.LIVEKIT_INTERNAL_URL!, key: env.LIVEKIT_API_KEY!, secret: env.LIVEKIT_API_SECRET! } })
  await new Promise<void>((r) => app.server.listen(0, '127.0.0.1', r))
  const base = `http://localhost:${(app.server.address() as AddressInfo).port}`
  const browser = await chromium.launch({ channel: 'chrome', headless: !env.HEADED, args: [
    '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', ...args] })
  const errors: string[] = [], logs: string[] = [], pages: Page[] = []

  async function person(name: string, invite: string, width = 1440, height = 900, using = browser) {
    const context = await using.newContext({ viewport: { width, height } })
    await context.grantPermissions(['camera', 'microphone'])
    // Keeps every connection, so tests can read what is really sent and received.
    await context.addInitScript(() => {
      const w = window as unknown as { pcs: RTCPeerConnection[]; sounds: string[] }
      w.pcs = []
      w.sounds = []
      addEventListener('usecord:sound', (e) => w.sounds.push((e as CustomEvent<string>).detail))
      const PC = window.RTCPeerConnection
      window.RTCPeerConnection = class extends PC { constructor(c?: RTCConfiguration) { super(c); w.pcs.push(this) } }
    })
    const page = await context.newPage()
    page.setDefaultTimeout(15_000)
    pages.push(page)
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`${name}: ${m.text()}`) })
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`))
    page.on('dialog', (d) => d.accept())
    await page.goto(`${base}/#invite=${invite}`)
    await page.getByLabel('Nombre').fill(name)
    await page.getByLabel('Correo electrónico').fill(crypto.randomUUID() + '@example.com')
    await page.getByLabel('Contraseña', { exact: true }).fill('contraseña-de-prueba')
    await page.getByRole('button', { name: 'Crear cuenta' }).click()
    if (invite === app.firstInvite) await page.getByRole('button', { name: 'Ahora no' }).click() // The first steps have their own test.
    await toGeneral(page)
    return page
  }
  const invite = async (admin: Page) => {
    await admin.getByRole('button', { name: 'Invitar' }).click()
    const code = (await admin.getByLabel('Enlace de invitación').inputValue()).split('invite=')[1]!
    await admin.getByRole('button', { name: 'Copiar' }).evaluate((b) => b.closest('[data-slot=invite]')!.setAttribute('hidden', ''))
    return code
  }
  const roomId = async (page: Page) => {
    const me = await (await page.request.get(base + '/api/me')).json()
    return (me.channels as { id: string; type: string }[]).find((c) => c.type === 'voice')!.id
  }
  const dump = async () => {
    for (const p of pages) console.log('--- pantalla:', (await p.locator('main').innerText().catch(() => '')).slice(0, 600))
    console.log(logs.slice(-12).join('\n'), errors)
    if (shots) await pages[0]?.screenshot({ path: join(shots, 'fail.png') })
  }
  const stop = async () => {
    await browser.close()
    await app.close()
    await rm(dir, { recursive: true, force: true })
  }
  return { app, base, browser, errors, person, invite, roomId, join: enterRoom, dump, stop }
}

export type Stage = Awaited<ReturnType<typeof start>>

/** Runs a test on its own server. If it fails, prints what was on screen. */
export async function scenario(test: (t: Stage) => Promise<void>, options: Partial<Options> = {}) {
  const t = await start(['--use-fake-ui-for-media-stream'], options)
  try {
    await test(t)
    assert.deepEqual(t.errors, [])
  } catch (e) {
    await t.dump()
    throw e
  } finally {
    await t.stop()
  }
}

export const playing = (page: Page, selector: string) => page.waitForFunction((s) => {
  const v = document.querySelector<HTMLVideoElement>(s); return !!v && v.videoWidth > 0 && v.currentTime > 0 }, selector, { timeout: 20_000 })

/** Waits until the call has that many people. The number isn't on screen, only in the button's data. */
export const inRoom = (page: Page, people: number, timeout = 15_000) => page.locator(`.controls [data-people="${people}"]`).waitFor({ timeout })
