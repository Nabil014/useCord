// Takes the pictures of the app that the landing page shows, from the app itself with made-up people.
// After a change that shows in them: npm run build && npm run portada (needs Chrome and `npm run livekit`).
import { writeFile, mkdir } from 'node:fs/promises'
import type { Page } from 'playwright-core'
import { api } from '../test/support/actions.ts'
import { inRoom, scenario } from '../test/support/browser.ts'

await mkdir('public/landing', { recursive: true })
await scenario(async (t) => {
  const nico = await t.person('Nico', t.app.firstInvite!)
  const { code } = await api<{ code: string }>(t, nico, 'POST', '/invites', { uses: 10 })
  const elena = await t.person('Elena', code), ruben = await t.person('Rubén', code), sofia = await t.person('Sofía', code), julia = await t.person('Julia', code)
  const everyone: [Page, string][] = [[nico, 'Nico'], [elena, 'Elena'], [ruben, 'Rubén'], [sofia, 'Sofía'], [julia, 'Julia']]
  await api(t, nico, 'POST', '/office', { name: 'Brisa', teams: ['Diseño', 'Desarrollo', 'Ventas', 'Soporte'] })

  // Their faces are the landing page's own.
  const visitor = await (await t.browser.newContext({ deviceScaleFactor: 3 })).newPage()
  await visitor.goto(t.base)
  for (const [page, name] of everyone) {
    const face = visitor.locator(`[data-face="${name}"]`).first()
    await face.evaluate((e) => { const copy = e.cloneNode(true) as SVGElement; copy.setAttribute('style', 'position:fixed;inset:0 auto auto 0;width:160px;height:160px;z-index:99;border-radius:0'); copy.id = 'face'; document.body.append(copy) })
    const png = await visitor.screenshot({ clip: { x: 0, y: 0, width: 160, height: 160 } })
    await visitor.evaluate(() => document.getElementById('face')!.remove())
    const done = await page.request.put(t.base + '/api/me/avatar', { data: png, headers: { 'content-type': 'image/png', origin: t.base } })
    if (!done.ok()) throw new Error('No se pudo poner la foto: ' + await done.text())
  }

  const enter = async (page: Page, room: string) => {
    await page.getByRole('navigation', { name: 'Canales' }).getByRole('button', { name: new RegExp('^' + room) }).first().click()
    await page.getByRole('main').getByRole('button', { name: 'Entrar', exact: true }).click()
  }
  for (const page of [nico, elena, ruben, sofia]) await enter(page, 'Diseño')
  await enter(julia, 'Ventas')
  await inRoom(nico, 4)
  for (const page of [nico, elena, ruben, sofia]) {
    const main = page.getByRole('main'), off = main.getByRole('button', { name: 'Activar micro', exact: true })
    await off.or(main.getByRole('button', { name: 'Silenciar', exact: true })).and(page.locator(':enabled')).waitFor()
    if (await off.isVisible()) await off.click()
  }
  const { channels } = await api<{ channels: { id: string; name: string }[] }>(t, nico, 'GET', '/me')
  const id = (name: string) => channels.find((c) => c.name === name)!.id
  for (const [text, col] of [['Textos del registro', 'todo'], ['Probar en el teléfono', 'todo'], ['Botón de Google', 'doing'], ['Propuesta elegida', 'done'], ['Nuevo logo', 'done']]) {
    await api(t, nico, 'POST', `/voice/${id('Diseño')}/cards`, { text })
    const { cards } = await api<{ cards: { id: string; text: string }[] }>(t, nico, 'GET', `/voice/${id('Diseño')}/meeting`)
    if (col !== 'todo') await api(t, nico, 'PATCH', '/cards/' + cards.find((c) => c.text === text)!.id, { column: col })
  }
  const save = async (page: Page, file: string, quality: number) => {
    await page.waitForTimeout(1200)
    for (const x of [620, 640]) await page.mouse.move(x, 620) // Over the call, so its buttons show.
    await page.waitForTimeout(400)
    const png = (await page.screenshot()).toString('base64')
    const webp = await visitor.evaluate(async ([png, quality]) => {
      const image = await createImageBitmap(await (await fetch('data:image/png;base64,' + png)).blob())
      const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
      canvas.getContext('2d')!.drawImage(image, 0, 0)
      return canvas.toDataURL('image/webp', quality as number).split(',')[1]!
    }, [png, quality] as const)
    await writeFile('public/landing/' + file, Buffer.from(webp, 'base64'))
  }

  // A second look at the same office, twice as sharp.
  const open = async (page: Page, width: number, height: number) => {
    const context = await t.browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, storageState: await page.context().storageState(), permissions: ['camera', 'microphone'], hasTouch: width < 760, isMobile: width < 760 })
    const copy = await context.newPage()
    await copy.goto(t.base)
    return copy
  }
  const big = await open(nico, 1360, 750)
  await enter(big, 'Diseño')
  await inRoom(big, 4)
  await big.getByRole('main').getByRole('button', { name: 'Herramientas' }).click()
  await big.getByRole('menuitem', { name: 'Tablero' }).click()
  await save(big, 'oficina.webp', 0.82)

  const me = (await api<{ user: { id: string } }>(t, ruben, 'GET', '/me')).user.id
  await api(t, elena, 'POST', '/requests', { to: me, kind: 'review', text: 'Registro en un solo paso' })
  const small = await open(ruben, 390, 550)
  await small.getByText('Registro en un solo paso').first().waitFor()
  await save(small, 'telefono.webp', 0.82)
})
