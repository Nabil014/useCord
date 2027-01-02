// The chat of a room, and the call from the rest of the app.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { problems } from '../support/a11y.ts'
import { board, openBoard, turnCameraOn, write } from '../support/actions.ts'
import { inRoom, playing, scenario, shots, step } from '../support/browser.ts'

await scenario(async (t) => {
  const ana = await t.person('Ana', t.app.firstInvite!)
  const beto = await t.person('Beto', await t.invite(ana))
  for (const p of [ana, beto]) await t.join(p)
  await turnCameraOn(ana)

  // The room has its own chat, beside the call.
  await ana.getByRole('button', { name: 'Chat de la sala' }).click()
  await write(ana, 'Se ve bien la pantalla')
  await beto.getByRole('button', { name: 'Chat de la sala' }).locator('[data-slot=badge]').waitFor()
  await beto.getByRole('button', { name: 'Chat de la sala' }).click()
  await beto.getByText('Se ve bien la pantalla').waitFor()
  await beto.getByRole('button', { name: 'Chat de la sala' }).locator('[data-slot=badge]').waitFor({ state: 'detached' })
  await beto.getByRole('main').getByRole('button', { name: 'Silenciar' }).waitFor()
  if (shots) await beto.screenshot({ path: join(shots, 'chat-de-sala.png') })
  await write(beto, 'Perfecta')
  await ana.getByRole('log').getByText('Perfecta').waitFor()
  await beto.getByRole('button', { name: 'Chat de la sala' }).click()
  await beto.getByRole('log').waitFor({ state: 'detached' })
  await ana.getByRole('button', { name: 'Chat de la sala' }).click()
  step('cada sala de voz tiene su chat')

  await ana.getByRole('button', { name: /general/ }).first().click()
  assert.equal(await ana.getByText('Perfecta').count(), 0)
  // Elsewhere in the app, the sidebar keeps the call at hand: going back, the microphone and turning off what is on.
  const panel = ana.getByRole('region', { name: 'Llamada en curso' }), foot = ana.locator('nav footer')
  await panel.getByText('Volver a la sala').waitFor()
  await foot.getByText('En Sala principal').waitFor()
  assert.equal(await foot.getByText('En línea').count(), 0)
  await foot.locator('.me').hover()
  await foot.getByText('@Ana', { exact: true }).waitFor()
  await foot.getByText('En Sala principal').waitFor({ state: 'hidden' })
  await panel.getByRole('button', { name: 'Silenciar' }).click()
  await panel.getByRole('button', { name: 'Activar micro' }).click()
  await panel.getByRole('button', { name: 'Silenciar' }).waitFor()
  await panel.getByRole('button', { name: 'Apagar cámara' }).click()
  await panel.getByRole('button', { name: 'Apagar cámara' }).waitFor({ state: 'detached' })
  assert.deepEqual(await problems(ana), [])
  if (shots) await ana.screenshot({ path: join(shots, 'panel-lateral.png') })
  await ana.getByTitle('Ver la llamada').click()
  await panel.waitFor({ state: 'detached' }) // The call has all of it: nothing twice.
  await ana.getByRole('main').getByRole('button', { name: 'Compartir pantalla' }).click()
  await ana.getByRole('button', { name: /general/ }).first().click()
  await playing(beto, '.tile.shared video')
  await panel.getByRole('button', { name: 'Dejar de compartir' }).click()
  await openBoard(beto)
  await board(beto).getByRole('button', { name: 'Campana' }).click()
  await beto.getByRole('img', { name: 'Sonido de Beto' }).waitFor()
  await beto.keyboard.press('Escape')
  await ana.getByRole('button', { name: 'Salir', exact: true }).last().click()
  await inRoom(beto, 1)
  step('chat durante la llamada y salir')
  await ana.getByRole('button', { name: 'Abrir chat de Sala principal' }).click({ force: true })
  await ana.getByRole('log').getByText('Perfecta').waitFor()
  await ana.getByText('No estás en esta sala.').waitFor()
  await inRoom(beto, 1)
  await ana.getByRole('button', { name: /general/ }).first().click()
  step('leer el chat de una sala sin entrar')
})
