// Sharing the screen during a call.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { heard, turnCameraOn } from '../support/actions.ts'
import { playing, scenario, shots, step } from '../support/browser.ts'

await scenario(async (t) => {
  const ana = await t.person('Ana', t.app.firstInvite!)
  const beto = await t.person('Beto', await t.invite(ana))
  for (const p of [ana, beto]) await t.join(p)
  for (const p of [ana, beto]) await turnCameraOn(p)

  const resolution = beto.getByRole('main').getByRole('button', { name: 'Resolución de la pantalla compartida' })
  const sideResolution = beto.getByRole('region', { name: 'Llamada en curso' }).getByRole('button', { name: 'Resolución de la pantalla compartida' })
  await resolution.click()
  await beto.getByRole('button', { name: '1440p · 60 fps' }).click()
  await sideResolution.click()
  await beto.getByRole('button', { name: '1440p · 60 fps', pressed: true }).waitFor()
  await beto.getByRole('button', { name: '720p · 30 fps' }).click()
  await resolution.click()
  await beto.getByRole('button', { name: '720p · 30 fps', pressed: true }).waitFor()
  await beto.keyboard.press('Escape')
  await beto.locator('.share .menu').waitFor({ state: 'hidden' })
  await beto.getByRole('main').getByRole('button', { name: 'Compartir pantalla' }).click()
  // The screen is one more tile in the grid: nothing comes to the front until you click it.
  await playing(ana, '.tiles:not(.strip) .tile.shared video')
  await heard(ana, 'screenOn')
  assert.equal(await ana.locator('.stage').count(), 0)
  assert.equal(await ana.locator('.tiles .tile').count(), 3)
  assert.ok(await resolution.isDisabled() && await sideResolution.isDisabled())
  if (shots) await ana.screenshot({ path: join(shots, 'cuadricula.png') })
  // Someone else keeps the focus over the screen, which is not downloaded while it is small.
  await ana.getByRole('button', { name: 'Enfocar a Beto' }).click()
  await ana.locator('.stage.focused .tile', { hasText: 'Beto' }).waitFor()
  assert.equal(await ana.locator('.strip .tile.shared video').count(), 0)
  await ana.getByRole('button', { name: 'Enfocar la pantalla de Beto' }).click()
  await playing(ana, '.stage .screen video')
  if (shots) await ana.screenshot({ path: join(shots, 'screen.png') })
  await ana.getByRole('button', { name: 'Ver cuadrícula' }).click()
  await ana.locator('.stage').waitFor({ state: 'detached' })
  await playing(ana, '.tiles:not(.strip) .tile.shared video')
  await ana.getByRole('button', { name: 'Enfocar la pantalla de Beto' }).click()
  await playing(ana, '.stage .screen video')
  // Clicking it again goes back to the grid; in full screen it doesn't.
  await ana.getByRole('button', { name: 'Pantalla completa' }).click()
  await ana.waitForFunction(() => !!document.fullscreenElement)
  await ana.getByRole('button', { name: 'Quitar foco de la pantalla de Beto' }).waitFor({ state: 'hidden' })
  await ana.getByRole('button', { name: 'Pantalla completa' }).click()
  await ana.waitForFunction(() => !document.fullscreenElement)
  await ana.getByRole('button', { name: 'Quitar foco de la pantalla de Beto' }).click()
  await ana.locator('.stage').waitFor({ state: 'detached' })
  await ana.getByRole('button', { name: 'Enfocar la pantalla de Beto' }).click()
  await playing(ana, '.stage .screen video')
  // No black bars: the frame has the video's shape, also in a window of another shape.
  const before = ana.viewportSize()!
  for (const size of [{ width: 1000, height: 1000 }, { width: 1600, height: 600 }]) {
    await ana.setViewportSize(size)
    await ana.waitForFunction(() => {
      const video = document.querySelector<HTMLVideoElement>('.stage video')!, frame = document.querySelector('.screen')!.getBoundingClientRect()
      return Math.abs(frame.width / frame.height / (video.videoWidth / video.videoHeight) - 1) < 0.02
    })
  }
  await ana.setViewportSize(before)
  step('pantalla compartida, en foco y en la cuadrícula, sin márgenes negros')

  // Room for one screen only: the second person is told why, and gets it when the first stops.
  const room = await t.roomId(ana)
  await ana.request.patch(`${t.base}/api/channels/${room}`, { data: { maxScreens: 1 } })
  await ana.getByRole('main').getByRole('button', { name: 'Compartir pantalla' }).click()
  await ana.getByText('Ya hay 1 pantallas compartidas').waitFor()
  await beto.getByRole('main').getByRole('button', { name: 'Dejar de compartir' }).click()
  await ana.locator('.stage').waitFor({ state: 'detached' })
  await heard(ana, 'screenOff')
  assert.ok(await resolution.isEnabled())
  await ana.getByRole('main').getByRole('button', { name: 'Compartir pantalla' }).click()
  await playing(beto, '.tile.shared video')
  await ana.getByRole('main').getByRole('button', { name: 'Dejar de compartir' }).click()
  step('límite de pantallas por sala')
})
