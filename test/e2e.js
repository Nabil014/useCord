// Real browsers against a real LiveKit. Needs Google Chrome and `npm run livekit`; uses a throwaway database.
// CROWD=97 adds that many simulated people with cameras (needs Docker).
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { createApp } from '../server/app.js'

const crowd = Number(process.env.CROWD) || 0, shots = process.env.SHOTS
const env = process.env
const dir = await mkdtemp(join(tmpdir(), 'usecord-e2e-'))
const app = await createApp({ dataDir: dir, livekit: {
  url: env.LIVEKIT_URL, internalUrl: env.LIVEKIT_INTERNAL_URL, key: env.LIVEKIT_API_KEY, secret: env.LIVEKIT_API_SECRET } })
await new Promise((r) => app.server.listen(0, '127.0.0.1', r))
const base = `http://localhost:${app.server.address().port}`
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
  '--auto-select-tab-capture-source-by-title=PELICULA', '--autoplay-policy=no-user-gesture-required'] })
const box = `usecord-crowd-${process.pid}`
const errors = [], pages = [], logs = []
const step = (s) => console.log('ok ', s)
const playing = (page, sel) => page.waitForFunction((s) => {
  const v = document.querySelector(s); return v && v.videoWidth > 0 && v.currentTime > 0 }, sel, { timeout: 20_000 })

// Records every connection and captured screen, so the real numbers can be read below.
const spy = () => {
  window.pcs = []
  const PC = window.RTCPeerConnection
  window.RTCPeerConnection = class extends PC { constructor(...a) { super(...a); window.pcs.push(this) } }
  const get = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices)
  navigator.mediaDevices.getDisplayMedia = async (o) => { const s = await get(o); window.screenTrack = s.getVideoTracks()[0]; return s }
}
const sending = (page) => page.evaluate(async () => {
  const out = [JSON.stringify(window.screenTrack?.getSettings())]
  for (const pc of window.pcs) for (const s of (await pc.getStats()).values()) {
    if (s.type === 'outbound-rtp' && s.kind === 'video') out.push([s.rid, s.active, s.frameWidth, s.frameHeight, s.framesPerSecond, s.encoderImplementation, s.qualityLimitationReason, s.targetBitrate].join(' '))
  }
  return out.join('\n      ')
})

async function person(name, invite) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await context.addInitScript(spy)
  const page = await context.newPage()
  page.setDefaultTimeout(10_000)
  pages.push(page)
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && logs.push(`${name}: ${m.text()}`))
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`))
  page.on('dialog', (d) => d.accept())
  await page.goto(`${base}/#invite=${invite}`)
  await page.getByLabel('Nombre').fill(name)
  await page.getByLabel('Contraseña').fill('contraseña-de-prueba')
  await page.getByRole('button', { name: 'Crear cuenta' }).click()
  await page.getByLabel('Mensaje', { exact: true }).waitFor()
  return page
}
try {
  const ana = await person('Ana', app.firstInvite)
  await ana.getByRole('button', { name: 'Invitar' }).click()
  const link = await ana.getByLabel('Enlace de invitación').inputValue()
  const beto = await person('Beto', link.split('invite=')[1])
  step('cuentas por invitación')

  await ana.getByLabel('Mensaje', { exact: true }).fill('Hola Beto')
  await ana.keyboard.press('Enter')
  await beto.getByText('Hola Beto').waitFor()
  await beto.locator('input[type=file]').setInputFiles({ name: 'notas.txt', mimeType: 'text/plain', buffer: Buffer.from('x') })
  await beto.getByRole('button', { name: 'Enviar' }).click()
  await ana.getByText('notas.txt').waitFor()
  if (shots) await ana.screenshot({ path: join(shots, 'chat.png') })
  step('chat y archivos en vivo')

  for (const p of [ana, beto]) {
    await p.getByRole('button', { name: /Sala principal/ }).first().click()
    await p.getByRole('button', { name: 'Silenciar' }).waitFor()
    await p.getByRole('button', { name: 'Encender cámara' }).click()
  }
  await playing(ana, '.tile:nth-child(2) video')
  await playing(beto, '.tile:nth-child(2) video')
  await ana.waitForFunction(() => [...document.querySelectorAll('.call audio')].some((a) => a.srcObject && !a.paused))
  step('voz y cámaras en los dos sentidos')

  if (crowd) {
    const room = (await (await ana.request.get(base + '/api/me')).json()).channels.find((c) => c.type === 'voice').id
    spawn('docker', ['run', '--rm', '--name', box, '--network', 'container:usecord-livekit-1', '-e', 'LIVEKIT_API_KEY', '-e', 'LIVEKIT_API_SECRET',
      '-e', 'LIVEKIT_URL=ws://127.0.0.1:7880', 'livekit/livekit-cli:latest', 'load-test', '--room', room, '--video-publishers', String(crowd),
      '--num-per-second', '15', '--duration', '60s'], { stdio: ['ignore', 'ignore', 'inherit'] })
    await ana.getByText(`${crowd + 2} en la sala`).waitFor({ timeout: 45_000 })
    await ana.waitForFunction(() => {
      const v = [...document.querySelectorAll('.tile video')]
      return v.length === 16 && v.every((e) => e.videoWidth > 0)
    }, null, { timeout: 30_000 })
    if (shots) await ana.screenshot({ path: join(shots, 'crowd.png') })
    step(`${crowd + 2} personas; la primera página muestra 16 cámaras`)
    await ana.getByRole('button', { name: 'Siguiente' }).click()
    await ana.waitForFunction(() => {
      const v = [...document.querySelectorAll('.tile video')]
      return v.length === 16 && v.every((e) => e.videoWidth > 0)
    }, null, { timeout: 30_000 })
    step('cambiar de página carga otras 16 cámaras')
  }

  const film = await beto.context().newPage()
  await film.setViewportSize({ width: 2560, height: 1440 })
  await film.setContent(`<title>PELICULA</title><style>body{margin:0}</style><canvas width=2560 height=1440></canvas><script>
    const c=document.querySelector('canvas').getContext('2d');let n=0;(function f(){n++;
    for(let i=0;i<64;i++){c.fillStyle='hsl('+(n*3+i*20)+' 70% 50%)';c.fillRect((i%8)*320+n%40,(i>>3)*180,320,180)}
    c.fillStyle='#fff';c.font='200px sans-serif';c.fillText(n,900,760);requestAnimationFrame(f)})()</script>`)
  await beto.bringToFront()
  await beto.getByLabel('Calidad de la pantalla compartida').selectOption(env.PRESET || 'game')
  await beto.getByRole('button', { name: 'Compartir pantalla' }).click()
  await film.bringToFront()
  await playing(ana, '.stage video')
  await ana.waitForTimeout(12_000)
  console.log('    enviado: ', await beto.locator('.quality').textContent())
  console.log('    recibido:', await ana.locator('.quality').textContent())
  if (env.DEBUG) console.log('     ', await sending(beto))
  if (shots) await ana.screenshot({ path: join(shots, 'screen.png') })
  if (env.DEBUG) {
    await ana.getByRole('button', { name: 'Pantalla completa' }).click()
    await ana.waitForTimeout(8000)
    console.log('    a pantalla completa:', await ana.locator('.quality').textContent(), '\n     ', await sending(beto))
    await ana.evaluate(() => document.exitFullscreen())
  }
  step('pantalla compartida')

  await ana.getByRole('button', { name: /general/ }).first().click()
  await ana.getByText('En llamada: Sala principal').waitFor()
  await ana.getByRole('button', { name: 'Salir', exact: true }).last().click()
  await beto.waitForFunction((n) => document.querySelector('.pager').textContent.startsWith(`${n} en`), crowd + 1, { timeout: 15_000 })
  step('chat durante la llamada y salir')
  assert.deepEqual(errors, [])
} catch (e) {
  for (const p of pages) console.log('--- pantalla:', await p.locator('main').innerText().catch(() => ''))
  console.log(logs.slice(-12).join('\n'), errors)
  if (shots) await pages[0]?.screenshot({ path: join(shots, 'fail.png') })
  throw e
} finally {
  if (crowd) spawnSync('docker', ['rm', '-f', box], { stdio: 'ignore' })
  await browser.close()
  await app.close()
  await rm(dir, { recursive: true, force: true })
}
