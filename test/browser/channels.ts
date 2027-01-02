// Channels: creating, unread messages, silencing and deleting.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { problems } from '../support/a11y.ts'
import { write } from '../support/actions.ts'
import { scenario, shots, step } from '../support/browser.ts'

await scenario(async (t) => {
  const ana = await t.person('Ana', t.app.firstInvite!)
  const beto = await t.person('Beto', await t.invite(ana))
  const box = beto.getByLabel('Mensaje', { exact: true })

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
  await beto.locator('[data-slot=badge]', { hasText: '1' }).waitFor()
  await beto.getByRole('button', { name: /proyectos/ }).first().click()
  await beto.getByText('Nuevo en proyectos').waitFor()
  assert.equal(await beto.locator('[data-slot=badge]').count(), 0)
  step('crear canales y aviso de no leídos')

  // Silencing a channel: it is remembered, still counts what is unread, and can be undone.
  const mute = ana.getByRole('button', { name: 'Silenciar avisos de general' })
  await ana.getByRole('button', { name: /general/ }).first().hover()
  await mute.click()
  await ana.locator('[data-silenced]', { hasText: 'general' }).waitFor()
  await ana.reload()
  assert.equal(await mute.getAttribute('aria-pressed'), 'true')
  await ana.getByRole('button', { name: /proyectos/ }).first().click()
  await write(beto, 'nada') // Beto is on proyectos.
  await beto.getByRole('button', { name: /general/ }).first().click()
  await write(beto, '@Ana sin ruido')
  await ana.locator('[data-silenced] [data-slot=badge]').waitFor()
  assert.deepEqual(await problems(ana), [])
  if (shots) await ana.screenshot({ path: join(shots, 'silenciado.png') })
  await mute.click()
  await ana.locator('[data-silenced]').waitFor({ state: 'detached' })
  await ana.getByRole('button', { name: /general/ }).first().click()
  await ana.getByRole('button', { name: /proyectos/ }).first().click()
  await beto.getByRole('button', { name: /proyectos/ }).first().click()
  step('silenciar un canal')

  // Each channel has its address: back, forward and reloading keep you where you were.
  const title = (name: string) => ana.getByRole('main').getByRole('heading', { level: 2, name, exact: true }).waitFor()
  await ana.goBack()
  await title('general')
  await ana.goForward()
  await title('proyectos')
  await ana.reload()
  await title('proyectos')
  step('atrás, adelante y recargar')

  // From another chat, the side panel says who is writing where.
  await beto.getByRole('button', { name: /general/ }).first().click()
  await box.pressSequentially('mira')
  const dots = ana.getByRole('navigation', { name: 'Canales' }).getByRole('img', { name: 'Beto está escribiendo…' })
  await dots.waitFor()
  assert.deepEqual(await problems(ana), [])
  if (shots) await ana.screenshot({ path: join(shots, 'escribiendo-canal.png') })
  await ana.getByRole('button', { name: /general/ }).first().click()
  await dots.waitFor({ state: 'detached' }) // The open chat says it over its box.
  await box.fill('')
  for (const p of [ana, beto]) await p.getByRole('button', { name: /proyectos/ }).first().click()
  step('quién escribe en otro canal, en el panel')

  await ana.getByRole('button', { name: 'Editar proyectos' }).click({ force: true })
  await ana.getByRole('button', { name: 'Borrar canal' }).click()
  await beto.getByRole('button', { name: /proyectos/ }).first().waitFor({ state: 'detached' })
  step('borrar un canal')
})
