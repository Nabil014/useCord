// Talking to someone: it rings with a reason, and what happens if they can't or don't answer.
import assert from 'node:assert/strict'
import { api, hang, heard, mic, open, people, phone, reviewed, talk } from '../support/actions.ts'
import { inRoom, scenario, step } from '../support/browser.ts'

await scenario(async (t) => {
  const ana = await t.person('Ana', t.app.firstInvite!)
  const { code } = await api<{ code: string }>(t, ana, 'POST', '/invites', { uses: 2 })
  const beto = await t.person('Beto', code), caro = await t.person('Caro', code)
  const day = (p: typeof ana) => p.getByRole('navigation', { name: 'Canales' }).getByRole('button', { name: /^Mi día/ }).click()

  // Free: it rings with the reason, and it isn't closed until someone says so.
  await people(ana)
  await ana.getByRole('region', { name: 'Disponibles' }).getByText('Caro').waitFor()
  await reviewed(ana, 'personas')
  const ask = await talk(ana, 'Beto', '¿Cómo queda el menú en el teléfono?')
  await reviewed(ana, 'hablar')
  await ask.getByRole('button', { name: 'Llamar' }).last().click()
  const ring = beto.getByRole('alertdialog', { name: 'Llamada de Ana' })
  await ring.getByText('¿Cómo queda el menú en el teléfono?').waitFor()
  await heard(beto, 'ring')
  await reviewed(beto, 'suena')
  await ring.getByRole('button', { name: 'Hablar ahora' }).click()
  for (const p of [ana, beto]) { await inRoom(p, 2); await mic(p, 'Silenciar') }
  await hang(beto)
  await hang(ana)
  await ana.getByText('¿Quedó resuelto con Beto?').waitFor()
  await reviewed(ana, 'quedo-resuelto')
  await ana.getByRole('button', { name: 'Todavía no' }).click()
  await day(ana)
  await ana.getByRole('article', { name: 'Duda para Beto' }).getByRole('button', { name: 'Hablar con Beto' }).click()
  await ring.getByRole('button', { name: 'En 15 min' }).click()
  await ana.getByText('Beto no puede ahora').waitFor()
  await ana.getByRole('region', { name: 'Llamada en curso' }).waitFor({ state: 'detached' })
  step('llamar con motivo, y que siga pendiente')

  // Nobody answers: it is left in their day.
  const unanswered = Date.now()
  await (await talk(ana, 'Caro', 'Una firma para el contrato')).getByRole('button', { name: 'Llamar' }).last().click()
  await caro.getByRole('alertdialog', { name: 'Llamada de Ana' }).waitFor()

  await ana.getByText('Caro no contestó').waitFor({ timeout: 40_000 })
  assert.ok(Date.now() - unanswered > 29_000)
  await caro.getByRole('alertdialog').waitFor({ state: 'detached' })
  await day(caro)
  await caro.getByRole('article', { name: 'Duda de Ana' }).getByText('Una firma para el contrato').waitFor()
  step('sin respuesta queda en su día')

  // Concentrating: only a note, unless it is a blocker.
  await api(t, beto, 'PUT', '/me/focus', { on: true })
  await people(ana)
  await ana.getByRole('region', { name: 'Sin interrumpir' }).getByText('Beto').waitFor()
  const quiet = await talk(ana, 'Beto', 'No puedo publicar')
  await quiet.getByText(/En concentración/).waitFor()
  assert.equal(await quiet.getByRole('button', { name: 'Llamar' }).count(), 0)
  await quiet.getByLabel(/Me tiene bloqueado/).check()
  await beto.evaluate(() => { (window as unknown as { sounds: string[] }).sounds.length = 0 })
  await quiet.getByRole('button', { name: 'Llamar' }).last().click()
  await ring.getByText('No puedo publicar').waitFor()
  await beto.waitForTimeout(3000)
  assert.equal(await beto.evaluate(() => (window as unknown as { sounds: string[] }).sounds.filter((s) => s === 'ring').length), 1)
  await ring.getByRole('button', { name: 'Responder' }).click()
  await ring.getByLabel('Respuesta para Ana').fill('Prueba ahora: ya te di permiso')
  await reviewed(beto, 'responder')
  await ring.getByRole('button', { name: 'Enviar' }).click()
  await ana.getByText('Beto te respondió').waitFor()
  await ana.getByRole('region', { name: 'Llamada en curso' }).waitFor({ state: 'detached' })
  step('en concentración: un aviso, y un bloqueo suena una vez')

  const { context, page: hand, review, check } = await phone(t, 'móvil', { storageState: await ana.context().storageState() })
  await hand.goto(t.base + '/personas')
  await hand.getByRole('button', { name: 'Hablar con Caro' }).tap()
  await check('hablar')
  await open(hand, 'Cancelar')
  await check('personas')
  assert.deepEqual(review, [])
  await context.close()
})
