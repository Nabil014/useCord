// Real browsers against a real LiveKit: the features a person uses. Load and quality are in load.ts.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { playing, shots, start, step } from './harness.ts'

const t = await start(['--use-fake-ui-for-media-stream'])
try {
  const ana = await t.person('Ana', t.app.firstInvite!)
  const code = await t.invite(ana)
  const beto = await t.person('Beto', code)
  const caro = await t.person('Caro', code)
  step('cuentas por invitación')

  const write = async (page: typeof ana, text: string) => {
    await page.getByLabel('Mensaje', { exact: true }).fill(text)
    await page.getByLabel('Mensaje', { exact: true }).press('Enter')
  }
  await write(ana, 'Hola Beto')
  await beto.getByText('Hola Beto').waitFor()
  await beto.locator('input[type=file]').setInputFiles({ name: 'notas.txt', mimeType: 'text/plain', buffer: Buffer.from('x') })
  await beto.getByRole('button', { name: 'Enviar' }).click()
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
  await beto.getByRole('button', { name: 'Enviar' }).click()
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
  await beto.getByRole('button', { name: 'Enviar' }).click()
  await ana.getByText('tercero.txt').waitFor()
  step('escribir y adjuntar mientras se envía otro mensaje')

  for (const [section, name] of [['Texto', 'proyectos'], ['Voz y video', 'Reuniones']] as const) {
    await ana.getByRole('button', { name: `Crear canal en ${section}` }).click()
    await ana.getByLabel('Nombre del canal').fill(name)
    await ana.getByLabel('Nombre del canal').press('Enter')
    await beto.getByRole('button', { name: new RegExp(name) }).first().waitFor()
  }
  assert.equal(await beto.getByRole('button', { name: /Crear canal/ }).count(), 0)
  await ana.getByRole('button', { name: /proyectos/ }).first().click()
  await write(ana, 'Nuevo en proyectos')
  await beto.locator('.badge', { hasText: '1' }).waitFor()
  await beto.getByRole('button', { name: /proyectos/ }).first().click()
  await beto.getByText('Nuevo en proyectos').waitFor()
  assert.equal(await beto.locator('.badge').count(), 0)
  step('crear canales y aviso de no leídos')

  const me = await (await ana.request.get(t.base + '/api/me')).json()
  const projects = me.channels.find((c: { name: string }) => c.name === 'proyectos').id
  for (let i = 1; i <= 55; i++) await ana.request.post(`${t.base}/api/channels/${projects}/messages`, { data: { text: `mensaje ${i}` } })
  await beto.reload()
  await beto.getByRole('button', { name: /proyectos/ }).first().click()
  await beto.getByText('mensaje 55', { exact: true }).waitFor()
  assert.equal(await beto.getByText('Nuevo en proyectos').count(), 0)
  await beto.getByRole('button', { name: 'Ver mensajes anteriores' }).click()
  await beto.getByText('Nuevo en proyectos').waitFor()
  step('historial anterior')

  await ana.getByRole('button', { name: 'Borrar proyectos' }).click({ force: true })
  await beto.getByRole('button', { name: /proyectos/ }).first().waitFor({ state: 'detached' })
  step('borrar un canal')

  for (const p of [ana, beto, caro]) await t.join(p)
  for (const p of [ana, beto]) await p.getByRole('button', { name: 'Encender cámara' }).click()
  await playing(ana, '.tile:nth-child(2) video, .tile:nth-child(3) video')
  await playing(beto, '.tile:nth-child(2) video, .tile:nth-child(3) video')
  await ana.waitForFunction(() => [...document.querySelectorAll('audio')].some((a) => a.srcObject && !a.paused))
  step('voz y cámaras en los dos sentidos')

  await ana.getByRole('button', { name: 'Miembros' }).click() // The list starts closed during a call.
  await ana.getByRole('button', { name: 'Expulsar a Caro' }).click({ force: true })
  await caro.getByRole('button', { name: 'Entrar', exact: true }).waitFor()
  await ana.getByText('2 en la sala').waitFor()
  step('expulsar a un miembro durante la llamada')

  await beto.getByRole('button', { name: 'Compartir pantalla' }).click()
  await playing(ana, '.stage video')
  if (shots) await ana.screenshot({ path: join(shots, 'screen.png') })
  step('pantalla compartida')

  await ana.getByRole('button', { name: /general/ }).first().click()
  await ana.getByText('En llamada: Sala principal').waitFor()
  await ana.getByRole('button', { name: 'Salir', exact: true }).last().click()
  await beto.getByText('1 en la sala').waitFor()
  step('chat durante la llamada y salir')
  assert.deepEqual(t.errors, [])
} catch (e) {
  await t.dump()
  throw e
} finally {
  await t.stop()
}
