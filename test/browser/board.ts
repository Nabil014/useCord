// The whiteboard in real browsers: two people, images, a lost connection, a call and a phone.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import type { Board } from '../../shared/schema.ts'
import { problems } from '../support/a11y.ts'
import { inRoom, shots, start, step } from '../support/browser.ts'

const t = await start(['--use-fake-ui-for-media-stream'])
try {
  const ana = await t.person('Ana', t.app.firstInvite!)
  const code = await t.invite(ana)
  const beto = await t.person('Beto', code)
  const outside: string[] = []
  for (const page of [ana, beto]) page.on('request', (r) => { if (/^https?:/.test(r.url()) && new URL(r.url()).hostname !== 'localhost') outside.push(r.url()) })
  const general = (await (await ana.request.get(t.base + '/api/me')).json()).channels.find((c: { type: string }) => c.type === 'text').id
  const saved = async (channel = general): Promise<Board['elements']> =>
    ((await (await ana.request.get(`${t.base}/api/channels/${channel}/board`)).json()) as Board).elements.filter((e) => !e.isDeleted)
  const settle = async (what: string, check: () => Promise<boolean>) => {
    for (let i = 0; i < 100; i++) { if (await check()) return; await new Promise((r) => setTimeout(r, 100)) }
    assert.fail('no llegó: ' + what)
  }
  const toggle = (page: Page) => page.getByRole('button', { name: 'Pizarra', exact: true }).click()
  const canvas = (page: Page) => page.locator('canvas.interactive')
  /** Draws with a tool, by its key, between two points of the canvas. */
  const draw = async (page: Page, key: string, [x1, y1, x2, y2]: number[]) => {
    const box = (await canvas(page).boundingBox())!
    await page.locator('.excalidraw-container').focus()
    await page.keyboard.press('Escape')
    await page.keyboard.press(key)
    await page.mouse.move(box.x + x1!, box.y + y1!)
    await page.mouse.down()
    await page.mouse.move(box.x + x2!, box.y + y2!, { steps: 6 })
    await page.mouse.up()
  }
  /** How much is painted: someone else's drawing has to be on screen, not only on the server. */
  const ink = (page: Page) => page.locator('canvas.static').evaluate((c) => {
    const { data } = (c as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, (c as HTMLCanvasElement).width, (c as HTMLCanvasElement).height)
    let n = 0
    for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i]! - data[0]!) + Math.abs(data[i + 1]! - data[1]!) + Math.abs(data[i + 2]! - data[2]!) > 60) n++
    return n
  })

  await Promise.all([ana, beto].map(async (page) => { await toggle(page); await canvas(page).waitFor() }))
  await canvas(ana).click({ position: { x: 300, y: 500 } })
  await canvas(beto).click({ position: { x: 300, y: 500 } })
  assert.equal(await ink(beto), 0)
  await draw(ana, 'r', [300, 150, 500, 300])
  await settle('el rectángulo a la pantalla de Beto', async () => (await ink(beto)) > 200)
  await Promise.all([draw(ana, 'o', [560, 150, 700, 300]), draw(beto, 'p', [300, 400, 600, 450])])
  await settle('los tres dibujos', async () => (await saved()).length === 3)
  await settle('lo mismo en las dos pantallas', async () => { const [a, b] = await Promise.all([ink(ana), ink(beto)]); return a > 500 && Math.abs(a - b) < a * .1 })
  step('dos personas dibujan a la vez')

  await canvas(beto).click({ position: { x: 650, y: 480 } })
  await beto.keyboard.press('Escape')
  await beto.keyboard.press('t')
  await canvas(beto).click({ position: { x: 650, y: 480 } })
  await beto.keyboard.type('Plan común')
  await beto.keyboard.press('Escape')
  await settle('el texto', async () => (await saved()).some((e) => e.text === 'Plan común'))
  // Undoing only takes back your own things.
  const before = (await saved()).length
  await draw(ana, 'd', [750, 150, 850, 300])
  await settle('el rombo', async () => (await saved()).length === before + 1)
  await ana.keyboard.press('ControlOrMeta+z')
  await settle('deshacer', async () => (await saved()).length === before)
  step('texto y deshacer')

  const paste = (page: Page, type: string, name: string, base64: string) => page.evaluate(([type, name, data]) => {
    const files = new DataTransfer()
    files.items.add(new File([Uint8Array.from(atob(data!), (c) => c.charCodeAt(0))], name!, { type: type! }))
    const target = document.querySelector('canvas.interactive')!, box = target.getBoundingClientRect()
    target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: files, clientX: box.x + 850, clientY: box.y + 450 }))
  }, [type, name, base64])
  const red = await ana.evaluate(() => {
    const c = Object.assign(document.createElement('canvas'), { width: 120, height: 90 }), ctx = c.getContext('2d')!
    ctx.fillStyle = '#ff0000'
    ctx.fillRect(0, 0, 120, 90)
    return c.toDataURL('image/png').split(',')[1]!
  })
  const images = async () => (await saved()).filter((e) => e.type === 'image')
  const beforeImage = await ink(beto)
  await paste(ana, 'image/png', 'rojo.png', red)
  await settle('la imagen', async () => (await images()).length === 1)
  await settle('la imagen en la pantalla de Beto', async () => (await ink(beto)) > beforeImage + 3000)
  await paste(beto, 'image/svg+xml', 'verde.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="lime"/></svg>').toString('base64'))
  await settle('el SVG', async () => (await images()).length === 2)
  for (const e of await images()) {
    const res = await ana.request.get(`${t.base}/api/channels/${general}/board/images/${e.fileId}`)
    assert.deepEqual([res.status(), res.headers()['content-type']], [200, 'image/png'])
  }
  step('imágenes, también SVG')

  await canvas(ana).hover({ position: { x: 400, y: 350 } })
  await beto.locator('.UserList').waitFor()
  if (shots) for (const [name, page] of [['ana', ana], ['beto', beto]] as const) await page.screenshot({ path: join(shots, `pizarra-${name}.png`) })
  step('puntero de los demás')

  // Beto loses the connection, both go on drawing, and nothing is lost when it comes back.
  const count = (await saved()).length
  await beto.context().setOffline(true)
  await draw(beto, 'r', [500, 560, 560, 620])
  await beto.getByText(/No se guardó el último cambio/).waitFor()
  await draw(ana, 'r', [600, 560, 660, 620])
  await settle('lo de Ana', async () => (await saved()).length === count + 1)
  await beto.context().setOffline(false)
  await settle('lo de Beto al volver', async () => (await saved()).length === count + 2)
  await beto.getByText(/No se guardó el último cambio/).waitFor({ state: 'detached' })
  step('seguir dibujando sin conexión')

  // What was just drawn is saved even if you leave at once, and it is there on return.
  await draw(ana, 'o', [700, 560, 760, 620])
  await toggle(ana)
  await ana.getByLabel('Mensaje', { exact: true }).waitFor()
  await settle('lo último antes de salir', async () => (await saved()).length === count + 3)
  await ana.reload()
  await toggle(ana)
  await canvas(ana).waitFor()
  await settle('la pizarra guardada, con sus imágenes', async () => (await ink(ana)) > beforeImage + 3000)
  const versions = JSON.stringify(await saved())
  await ana.waitForTimeout(800)
  assert.equal(JSON.stringify(await saved()), versions) // Opening it changes nothing.
  step('salir y volver a abrir')

  // Unread messages keep counting while the board covers the chat.
  await toggle(beto)
  await beto.getByLabel('Mensaje', { exact: true }).fill('¿Lo ves?')
  await beto.getByLabel('Mensaje', { exact: true }).press('Enter')
  await ana.locator('nav [data-slot=badge]').first().waitFor()
  await toggle(ana)
  await ana.getByText('¿Lo ves?').waitFor()
  await ana.locator('nav [data-slot=badge]').first().waitFor({ state: 'detached' })
  step('mensajes sin leer con la pizarra abierta')

  // In a call: the board takes the screen, the call goes on, and the key to talk isn't a tool.
  await t.join(ana)
  await ana.getByRole('main').getByRole('button', { name: 'Dispositivos' }).click()
  await ana.getByLabel('Pulsar para hablar').check()
  await ana.getByRole('button', { name: 'Cerrar', exact: true }).click()
  await toggle(ana)
  await canvas(ana).waitFor()
  await ana.getByRole('region', { name: 'Llamada en curso' }).getByRole('button', { name: /Sala principal/ }).waitFor()
  await canvas(ana).click({ position: { x: 300, y: 300 } })
  const cursor = () => canvas(ana).evaluate((c) => (c as HTMLElement).style.cursor)
  const calm = await cursor(), talk = ana.getByRole('button', { name: 'Mantén para hablar (Espacio)' })
  await ana.keyboard.down('Space')
  await talk.and(ana.locator('[aria-pressed=true]')).waitFor() // Talking…
  assert.equal(await cursor(), calm) // …and not dragging the canvas, which is what the space bar does there.
  await ana.keyboard.up('Space')
  const room = await t.roomId(ana)
  await draw(ana, 'r', [300, 300, 400, 400])
  await settle('el dibujo de la sala', async () => (await saved(room)).length === 1)
  if (shots) await ana.screenshot({ path: join(shots, 'pizarra-llamada.png') })
  await ana.getByRole('region', { name: 'Llamada en curso' }).getByRole('button', { name: /Sala principal/ }).click()
  await inRoom(ana, 1)
  assert.equal(await canvas(ana).count(), 0)
  step('pizarra durante una llamada')

  await toggle(beto)
  await canvas(beto).waitFor()
  await beto.waitForTimeout(500) // Its colors fade in.
  await beto.locator('.App-toolbar__extra-tools-trigger').click()
  await beto.getByText('Puntero láser').waitFor()
  assert.equal(await beto.getByText('Incrustar Web').isVisible(), false)
  await beto.keyboard.press('Escape')
  const review = (await problems(beto)).map((p) => 'escritorio: ' + p)
  await beto.setViewportSize({ width: 390, height: 844 })
  await beto.getByRole('button', { name: 'Miembros', exact: true }).click() // Open on a wide screen, over the board here.
  await beto.waitForTimeout(500)
  if (shots) await beto.screenshot({ path: join(shots, 'pizarra-movil.png') })
  review.push(...(await problems(beto)).map((p) => 'teléfono: ' + p))
  assert.deepEqual(review, [])
  step('nombres, contraste y sin desbordes')

  assert.deepEqual(outside, []) // Fonts included: everything comes from our server.
  assert.deepEqual(t.errors, [])
  step('sin pedidos a otros servidores')
} catch (e) {
  await t.dump()
  throw e
} finally {
  await t.stop()
}
