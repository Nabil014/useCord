// The server's name, photo and theme, seen by everyone at once. Needs `npm run build` and `npm run livekit`.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { THEMES } from '../../shared/schema.ts'
import { problems } from '../support/a11y.ts'
import { dress, picture, write } from '../support/actions.ts'
import { scenario, shots, step } from '../support/browser.ts'

await scenario(async (t) => {
  const ana = await t.person('Ana', t.app.firstInvite!)
  const code = await t.invite(ana)
  const beto = await t.person('Beto', code)
  await t.person('Caro', code)
  step('cuentas por invitación')

  const editServer = ana.getByRole('button', { name: 'Editar servidor' })
  assert.equal(await beto.getByRole('button', { name: 'Editar servidor' }).count(), 0)
  const icon = await picture(ana)
  await editServer.click()
  const settings = ana.getByRole('dialog', { name: 'Editar servidor' })
  await settings.getByLabel('Nombre del servidor').fill('Equipo Sur')
  await settings.getByLabel('Foto del servidor').setInputFiles({ name: 'sur.png', mimeType: 'image/png', buffer: icon })
  const crop = settings.getByLabel('Recorte de la imagen')
  await crop.waitFor()
  const zoom = settings.getByRole('slider', { name: 'Zoom' })
  await zoom.press('End')
  await settings.getByText('Restablecer recorte').click()
  assert.equal(await zoom.inputValue(), '100')
  await zoom.press('End')
  const rect = (await crop.boundingBox())!
  await ana.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2)
  await ana.mouse.down()
  await ana.mouse.move(rect.x - rect.width * 4, rect.y, { steps: 8 })
  await ana.mouse.up()
  await crop.press('ArrowRight')
  assert.equal(await crop.evaluate(c => (c as HTMLCanvasElement).getContext('2d')!.getImageData(128, 128, 1, 1).data[2]), 255)
  assert.deepEqual(await problems(ana), [])
  await settings.getByText('Guardar').click()
  await settings.waitFor({ state: 'hidden' })
  await beto.getByRole('heading', { name: 'Equipo Sur' }).waitFor()
  await beto.waitForFunction(() => document.querySelector<HTMLImageElement>('.rail button > img')?.naturalWidth === 256)
  assert.ok(await beto.locator('.rail button > img').evaluate(img => {
    const ctx = document.createElement('canvas').getContext('2d')!
    ctx.drawImage(img as HTMLImageElement, 0, 0, 1, 1)
    return ctx.getImageData(0, 0, 1, 1).data[2]! > 240
  }))
  await editServer.click()
  await settings.getByText('Ajustar foto').click()
  await crop.waitFor()
  await settings.getByText('Quitar foto').click()
  await settings.getByLabel('Nombre del servidor').fill('useCord')
  await settings.getByText('Guardar').click()
  await settings.waitFor({ state: 'hidden' })
  await beto.getByRole('heading', { name: 'useCord' }).waitFor()
  step('nombre y foto del servidor en vivo')

  // Something of each kind to read over every theme.
  await dress(t, beto, 'Beto')
  await write(beto, 'Hola @Ana, **negrita** y `código`:\n> una cita\n```js\nconst hola = 1\n```')
  await ana.locator('article .code pre').waitFor()
  // The theme of the server: tried on by one, seen by everyone once saved.
  await ana.getByRole('button', { name: /general/ }).first().click()
  const themeOf = (page: typeof ana) => page.evaluate(() => document.documentElement.dataset.theme)
  const themes = ana.getByRole('dialog', { name: 'Editar servidor' })
  await editServer.click()
  await themes.getByRole('button', { name: 'Abisal' }).click()
  assert.deepEqual([await themeOf(ana), await themeOf(beto)], ['abisal', 'classic'])
  await themes.getByRole('button', { name: 'Cancelar' }).click()
  await themes.waitFor({ state: 'detached' })
  assert.equal(await themeOf(ana), 'classic')
  const bad: string[] = []
  const settled = () => ana.evaluate(() => Promise.allSettled(document.getAnimations().filter((a) => a instanceof CSSTransition).map((a) => a.finished)).then(() => {}))
  for (const [id, label] of Object.entries(THEMES)) {
    await editServer.click()
    await themes.getByRole('button', { name: label }).click()
    await settled()
    for (const p of await problems(ana)) bad.push(`${label}, diálogo: ${p}`)
    if (shots && id === 'dracula') await ana.screenshot({ path: join(shots, 'tema-elegir.png') })
    await themes.getByRole('button', { name: 'Guardar' }).click()
    await themes.waitFor({ state: 'detached' })
    await beto.waitForFunction((id) => document.documentElement.dataset.theme === id, id)
    await settled()
    for (const p of await problems(ana)) bad.push(`${label}: ${p}`)
    if (shots) await ana.screenshot({ path: join(shots, `tema-${id}.png`) })
  }
  assert.deepEqual(bad, [])
  await editServer.click()
  await ana.setViewportSize({ width: 390, height: 844 })
  assert.deepEqual(await problems(ana), [])
  await themes.getByRole('button', { name: 'Solarized' }).scrollIntoViewIfNeeded()
  if (shots) await ana.screenshot({ path: join(shots, 'movil-temas.png') })
  await ana.setViewportSize({ width: 1440, height: 900 })
  await themes.getByRole('button', { name: 'Cancha' }).click() // It stays, so calls and phones are checked with a theme too.
  await themes.getByRole('button', { name: 'Guardar' }).click()
  await themes.waitFor({ state: 'detached' })
  const banner = ana.locator('.side > .banner')
  assert.equal(await banner.locator('img').count(), 0) // Still, until the pointer is over it.
  await banner.hover()
  await banner.locator('img').waitFor()
  await ana.mouse.move(700, 400)
  await banner.locator('canvas').waitFor()
  step('tema del servidor')
})
