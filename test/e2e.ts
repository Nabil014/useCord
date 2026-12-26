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

  const create = async (name: string, type: string) => {
    await ana.getByRole('button', { name: 'Crear canal sin categoría' }).click()
    await ana.getByLabel('Nombre del canal').fill(name)
    await ana.getByRole('dialog').getByLabel('Tipo').selectOption(type)
    await ana.getByRole('button', { name: 'Guardar' }).click()
    await beto.getByRole('button', { name: new RegExp(name) }).first().waitFor()
  }
  await create('proyectos', 'text')
  await create('Reuniones', 'voice')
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

  await ana.getByRole('button', { name: 'Editar proyectos' }).click({ force: true })
  await ana.getByRole('button', { name: 'Borrar canal' }).click()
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

  // Room for one screen only: the second person is told why, and gets it when the first stops.
  const room = await t.roomId(ana)
  await ana.request.patch(`${t.base}/api/channels/${room}`, { data: { maxScreens: 1 } })
  await ana.getByRole('button', { name: 'Compartir pantalla' }).click()
  await ana.getByText('Ya hay 1 pantallas compartidas').waitFor()
  await beto.getByRole('button', { name: 'Dejar de compartir' }).click()
  await ana.locator('.stage').waitFor({ state: 'detached' })
  await ana.getByRole('button', { name: 'Compartir pantalla' }).click()
  await playing(beto, '.stage video')
  await ana.getByRole('button', { name: 'Dejar de compartir' }).click()
  step('límite de pantallas por sala')

  await ana.getByRole('button', { name: /general/ }).first().click()
  await ana.getByText('En llamada: Sala principal').waitFor()
  await ana.getByRole('button', { name: 'Salir', exact: true }).last().click()
  await beto.getByText('1 en la sala').waitFor()
  step('chat durante la llamada y salir')
  // Teams and private channels, as an administrator sets them up.
  await ana.getByRole('button', { name: 'Categoría', exact: true }).click()
  await ana.getByLabel('Nombre de la categoría').fill('Laburo')
  await ana.getByRole('button', { name: 'Guardar' }).click()
  await ana.getByRole('button', { name: 'Equipos', exact: true }).click()
  await ana.getByLabel('Nuevo equipo').fill('Desarrollo')
  await ana.getByRole('button', { name: 'Añadir' }).click()
  await ana.getByLabel('Nombre del equipo Desarrollo').waitFor()
  await ana.getByRole('button', { name: 'Cerrar', exact: true }).click()
  await ana.getByRole('button', { name: 'Crear canal en Laburo' }).click()
  await ana.getByLabel('Nombre del canal').fill('env')
  await ana.getByLabel('Canal privado').check()
  await ana.getByRole('dialog').getByLabel('Desarrollo').check()
  await ana.getByRole('button', { name: 'Guardar' }).click()
  await ana.getByRole('button', { name: /env \(privado\)/ }).waitFor()
  assert.equal(await beto.getByRole('button', { name: /env/ }).count(), 0)
  assert.equal(await beto.getByRole('button', { name: 'Laburo' }).count(), 0)
  const access = async (on: boolean) => {
    await ana.getByRole('button', { name: 'Equipos de Beto' }).click({ force: true })
    await ana.getByRole('dialog').getByLabel('Desarrollo').setChecked(on)
    await ana.getByRole('button', { name: 'Guardar' }).click()
  }
  await access(true)
  await beto.getByRole('button', { name: /env/ }).click()
  await write(beto, 'dentro')
  await access(false)
  await beto.getByRole('button', { name: /env/ }).waitFor({ state: 'detached' })
  step('categorías, equipos y canales privados')

  await ana.getByRole('button', { name: 'Laburo', exact: true }).click()
  assert.equal(await ana.getByRole('button', { name: 'Laburo', exact: true }).getAttribute('aria-expanded'), 'false')
  await ana.getByRole('button', { name: 'Laburo', exact: true }).click()
  await ana.getByRole('button', { name: /general/ }).first().dragTo(ana.getByRole('button', { name: 'Laburo', exact: true }))
  await ana.getByRole('region', { name: 'Laburo' }).getByRole('button', { name: /general/ }).first().waitFor()
  step('plegar y ordenar arrastrando')

  await beto.getByRole('button', { name: 'Sala temporal' }).click()
  await beto.getByText('1 en la sala').waitFor()
  await ana.getByRole('button', { name: /Sala de Beto/ }).first().waitFor()
  await beto.getByRole('button', { name: 'Salir', exact: true }).last().click()
  step('sala temporal')

  // Losing access in the middle of a call.
  await ana.request.patch(`${t.base}/api/channels/${room}`, { data: { private: false } })
  await t.join(beto)
  await ana.request.patch(`${t.base}/api/channels/${room}`, { data: { private: true, roles: [] } })
  await beto.getByText('La sala se ha borrado o ya no tienes acceso.').or(beto.getByText('Te han sacado de la sala.')).first().waitFor()
  step('quitar el acceso saca de la llamada')
  if (shots) await ana.screenshot({ path: join(shots, 'channels.png') })
  assert.deepEqual(t.errors, [])
} catch (e) {
  await t.dump()
  throw e
} finally {
  await t.stop()
}
