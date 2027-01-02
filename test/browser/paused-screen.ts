// A shared screen left in the grid pauses by itself. Apart from screen-share.ts because it has to wait.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import { problems } from '../support/a11y.ts'
import { playing, shots, start, step } from '../support/browser.ts'

/** Video bytes this page has received. Nobody turns a camera on, so they are the screen's. */
const received = (page: Page) => page.evaluate(async () => {
  let bytes = 0
  for (const pc of (window as unknown as { pcs: RTCPeerConnection[] }).pcs) {
    for (const s of (await pc.getStats()).values()) if (s.type === 'inbound-rtp' && s.kind === 'video') bytes += s.bytesReceived
  }
  return bytes
})

const t = await start(['--use-fake-ui-for-media-stream'])
try {
  const ana = await t.person('Ana', t.app.firstInvite!)
  const code = await t.invite(ana)
  const beto = await t.person('Beto', code)
  for (const p of [ana, beto]) await t.join(p)
  await beto.getByRole('main').getByRole('button', { name: 'Compartir pantalla' }).click()
  await playing(ana, '.tile.shared video')
  const from = Date.now()
  const paused = ana.getByText('En pausa · Pulsa para ver')
  await paused.waitFor({ timeout: 45_000 })
  assert.ok(Date.now() - from > 25_000, 'se pausó demasiado pronto')
  assert.equal(await ana.locator('.tile.shared video').count(), 0)
  await ana.locator('.tile.shared img').waitFor()
  await ana.waitForTimeout(2000) // What was on the way arrives.
  const before = await received(ana)
  await ana.waitForTimeout(3000)
  assert.equal(await received(ana), before, 'la pantalla en pausa se sigue descargando')
  assert.deepEqual(await problems(ana), [])
  if (shots) await ana.screenshot({ path: join(shots, 'pantalla-en-pausa.png') })
  // Whoever shares keeps seeing their own.
  assert.equal(await beto.getByText('En pausa · Pulsa para ver').count(), 0)
  await playing(beto, '.tile.shared video')
  step('la pantalla se pausa en la cuadrícula y deja de descargarse')

  await ana.getByRole('button', { name: 'Enfocar la pantalla de Beto' }).click()
  await playing(ana, '.stage .screen video')
  await ana.getByRole('button', { name: 'Ver cuadrícula' }).click()
  await playing(ana, '.tile.shared video')
  assert.equal(await paused.count(), 0)
  step('al pulsarla vuelve en vivo, también de regreso en la cuadrícula')
  assert.deepEqual(t.errors, [])
} catch (e) {
  await t.dump()
  throw e
} finally {
  await t.stop()
}
