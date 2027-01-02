// Sending messages: files, drafts, who is writing, and what arrives late.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { problems } from '../support/a11y.ts'
import { api, write } from '../support/actions.ts'
import { scenario, shots, step } from '../support/browser.ts'

await scenario(async (t) => {
  const ana = await t.person('Ana', t.app.firstInvite!)
  const beto = await t.person('Beto', await t.invite(ana))

  await write(ana, 'Hola Beto')
  await beto.getByText('Hola Beto').waitFor()
  await beto.locator('input[type=file]').setInputFiles({ name: 'notas.txt', mimeType: 'text/plain', buffer: Buffer.from('x') })
  await beto.getByRole('button', { name: 'Enviar', exact: true }).click()
  await ana.getByText('notas.txt').waitFor()
  step('chat y archivos en vivo')

  const box = beto.getByLabel('Mensaje', { exact: true })
  const attach = (name: string) => beto.locator('input[type=file]').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from('x') })
  // Holds Beto's next message until the returned function lets it through or makes it fail.
  const hold = async () => {
    let release!: (ok: boolean) => void
    const released = new Promise<boolean>((r) => { release = r })
    await beto.route('**/api/channels/*/messages', async (route) => {
      if (await released) await route.continue()
      else await route.fulfill({ status: 500, json: { error: 'Fallo de prueba.' } })
    }, { times: 1 })
    return release
  }
  let release = await hold()
  await attach('primero.txt')
  await write(beto, 'Primer mensaje')
  await beto.getByRole('progressbar', { name: 'Enviando primero.txt' }).waitFor()
  await box.fill('Segundo mensaje')
  await attach('segundo.txt')
  release(true)
  await ana.getByText('primero.txt').waitFor()
  await beto.getByRole('progressbar').waitFor({ state: 'detached' })
  assert.equal(await box.inputValue(), 'Segundo mensaje')
  await beto.getByRole('button', { name: 'Enviar', exact: true }).click()
  await ana.getByText('segundo.txt').waitFor()
  await ana.getByText('Segundo mensaje').waitFor()

  release = await hold()
  await attach('tercero.txt')
  await write(beto, 'Tercer mensaje')
  await beto.getByRole('progressbar').waitFor()
  await box.fill('y algo más')
  release(false)
  await beto.getByText('Fallo de prueba.').waitFor()
  assert.equal(await box.inputValue(), 'Tercer mensaje\ny algo más')
  await beto.getByRole('button', { name: 'Enviar', exact: true }).click()
  await ana.getByText('tercero.txt').waitFor()
  step('escribir y adjuntar mientras se envía otro mensaje')

  const text = (name: string) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('x') })
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpEfwAAAABJRU5ErkJggg==', 'base64')
  await beto.locator('input[type=file]').setInputFiles([text('acta.txt'), { name: 'punto.png', mimeType: 'image/png', buffer: png }, text('sobra.txt')])
  const picked = beto.getByRole('list', { name: 'Archivos adjuntos' })
  assert.equal(await picked.getByRole('listitem').count(), 3)
  await picked.getByRole('button', { name: 'Quitar sobra.txt' }).click()
  assert.deepEqual(await problems(beto), [])
  if (shots) await beto.screenshot({ path: join(shots, 'adjuntos.png') })
  // The second one fails: nothing is sent, and both come back with the text.
  let uploads = 0
  await beto.route('**/api/files?*', (route) => ++uploads === 2 ? route.fulfill({ status: 500, json: { error: 'Fallo de prueba.' } }) : route.continue())
  await write(beto, 'Van dos')
  await beto.getByText('punto.png: Fallo de prueba.').waitFor()
  assert.equal(await picked.getByRole('listitem').count(), 2)
  assert.equal(await box.inputValue(), 'Van dos')
  assert.equal(await ana.getByText('Van dos').count(), 0)
  await beto.unroute('**/api/files?*')
  await box.press('Enter')
  const both = ana.locator('article', { hasText: 'Van dos' }).last()
  await both.getByText('acta.txt').waitFor()
  await both.getByRole('img', { name: 'punto.png' }).waitFor()
  assert.equal(await ana.getByText('sobra.txt').count(), 0)
  await picked.waitFor({ state: 'detached' })
  step('varios archivos en un mensaje')

  // A draft per conversation: it survives changing and reloading, also when sending fails while you are elsewhere.
  const openChat = (name: RegExp) => beto.getByRole('button', { name }).first().click()
  await ana.getByRole('button', { name: 'Crear canal sin categoría' }).click()
  await ana.getByLabel('Nombre del canal').fill('borradores')
  await ana.getByRole('button', { name: 'Guardar' }).click()
  await box.fill('a medias en general')
  await openChat(/borradores/)
  await beto.getByPlaceholder('Mensaje en borradores').waitFor()
  assert.equal(await box.inputValue(), '')
  await box.fill('otra cosa')
  await openChat(/general/)
  assert.equal(await box.inputValue(), 'a medias en general')
  await beto.reload()
  await beto.getByPlaceholder('Mensaje en general').waitFor()
  assert.equal(await box.inputValue(), 'a medias en general')
  release = await hold()
  await box.press('Enter')
  await openChat(/borradores/)
  await beto.getByPlaceholder('Mensaje en borradores').waitFor()
  assert.equal(await box.inputValue(), 'otra cosa')
  await openChat(/general/)
  await beto.getByPlaceholder('Mensaje en general').waitFor()
  await box.fill('escrito después')
  release(false)
  await beto.getByText('Fallo de prueba.').waitFor({ state: 'hidden' })
  await beto.waitForFunction(() => document.querySelector<HTMLTextAreaElement>('[aria-label="Mensaje"]')?.value === 'a medias en general\nescrito después')
  await box.press('Enter')
  await ana.getByText('escrito después').waitFor()
  await openChat(/borradores/)
  await openChat(/general/)
  assert.equal(await box.inputValue(), '')
  await ana.getByRole('button', { name: 'Editar borradores' }).click({ force: true })
  await ana.getByRole('button', { name: 'Borrar canal' }).click()
  await beto.getByRole('button', { name: /borradores/ }).first().waitFor({ state: 'detached' })
  await openChat(/general/)
  step('borrador por conversación')

  await box.pressSequentially('hola a t')
  const writing = ana.getByRole('status').filter({ hasText: 'Beto está escribiendo…' })
  await ana.getByRole('button', { name: /general/ }).first().click()
  await box.pressSequentially('o') // Again, now that Ana is surely looking.
  await ana.waitForTimeout(3100)
  await box.pressSequentially('d')
  await writing.waitFor()
  const gap = (await writing.boundingBox())!.y - await ana.locator('.messages article .avatar').last().evaluate((el) => el.getBoundingClientRect().bottom)
  assert.ok(gap >= 6, `el aviso queda a ${gap}px del último mensaje`)
  assert.deepEqual(await problems(ana), [])
  assert.equal(await beto.getByText('está escribiendo').count(), 0) // Not to yourself.
  await box.fill('')
  await writing.waitFor({ state: 'detached', timeout: 2000 })
  await ana.waitForTimeout(100)
  await box.pressSequentially('otra vez')
  await writing.waitFor()
  await writing.waitFor({ state: 'detached', timeout: 9000 }) // Nobody typing any more.
  await box.fill('')
  step('aviso de «está escribiendo»')

  await api(t, ana, 'POST', '/channels', { name: 'proyectos', type: 'text' })
  await beto.getByRole('button', { name: /proyectos/ }).first().click()
  const me = await (await ana.request.get(t.base + '/api/me')).json()
  const projects = me.channels.find((c: { name: string }) => c.name === 'proyectos').id
  await ana.request.post(`${t.base}/api/channels/${projects}/messages`, { data: { text: 'Nuevo en proyectos' } })
  for (let i = 1; i <= 55; i++) await ana.request.post(`${t.base}/api/channels/${projects}/messages`, { data: { text: `mensaje ${i}` } })
  await beto.reload()
  await beto.getByRole('button', { name: /proyectos/ }).first().click()
  await beto.getByText('mensaje 55', { exact: true }).waitFor()
  assert.equal(await beto.getByText('Nuevo en proyectos').count(), 0)
  await beto.getByRole('button', { name: 'Ver mensajes anteriores' }).click()
  await beto.getByText('Nuevo en proyectos').waitFor()
  step('historial anterior')

  // The history can arrive late: what happens meanwhile must not be lost.
  const post = async (text: string): Promise<number> =>
    (await (await ana.request.post(`${t.base}/api/channels/${projects}/messages`, { data: { text } })).json()).id
  const edited = await post('por editar'), deleted = await post('por borrar')
  await beto.getByRole('button', { name: /general/ }).first().click()
  let ready = () => {}, letGo = () => {}
  const answered = new Promise<void>((r) => { ready = r }), held = new Promise<void>((r) => { letGo = r })
  await beto.route(`**/api/channels/${projects}/messages`, async (route) => {
    const response = await route.fetch()
    ready()
    await held
    await route.fulfill({ response })
  })
  await beto.getByRole('button', { name: /proyectos/ }).first().click()
  await answered
  await post('mientras se abría')
  await ana.request.patch(`${t.base}/api/messages/${edited}`, { data: { text: 'ya editado' } })
  await ana.request.delete(`${t.base}/api/messages/${deleted}`)
  await beto.waitForTimeout(500) // Time for the live events to get there first.
  letGo()
  await beto.getByText('mensaje 55', { exact: true }).waitFor()
  await beto.getByText('mientras se abría').waitFor()
  await beto.getByText('ya editado').waitFor()
  assert.equal(await beto.getByText('por borrar').count(), 0)
  await beto.unroute(`**/api/channels/${projects}/messages`)
  step('mensajes que llegan mientras se abre un canal')

  // The same when the app opens and its live connection takes longer than the history.
  const general = me.channels.find((c: { name: string }) => c.name === 'general').id
  const upgrade = t.app.server.listeners('upgrade') as ((...a: unknown[]) => void)[]
  let connect = () => {}
  t.app.server.removeAllListeners('upgrade')
  t.app.server.once('upgrade', (...a: unknown[]) => { connect = () => { for (const f of upgrade) f.apply(t.app.server, a) } })
  await beto.goto(`${t.base}/c/${general}`)
  await beto.getByText('Tercer mensaje').waitFor()
  await ana.request.post(`${t.base}/api/channels/${general}/messages`, { data: { text: 'antes de conectar' } })
  t.app.server.removeAllListeners('upgrade')
  for (const f of upgrade) t.app.server.on('upgrade', f)
  connect()
  await beto.getByText('antes de conectar').waitFor()
  step('mensajes que llegan antes de conectar')
})
