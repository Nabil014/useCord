// Talking to who is in a room: entering theirs, bringing them to yours, and the door of a private one.
import assert from 'node:assert/strict'
import { api, hang, mic, people, reviewed, talk } from '../support/actions.ts'
import { inRoom, scenario, step } from '../support/browser.ts'
import type { Me } from '../../shared/schema.ts'

await scenario(async (t) => {
  const ana = await t.person('Ana', t.app.firstInvite!)
  const { code } = await api<{ code: string }>(t, ana, 'POST', '/invites', { uses: 2 })
  const beto = await t.person('Beto', code), caro = await t.person('Caro', code)

  // A room is seen before entering, and Caro goes in without a microphone.
  await beto.getByRole('button', { name: /Sala principal/ }).first().click()
  await beto.getByText('No hay nadie ahora').waitFor()
  await beto.getByRole('main').getByRole('button', { name: 'Entrar', exact: true }).click()
  await mic(beto, 'Silenciar')
  await caro.getByRole('button', { name: /Sala principal/ }).first().click()
  await caro.getByRole('list', { name: 'Quién está' }).getByText('Beto').waitFor()
  await reviewed(caro, 'asomarse')
  const join = await talk(caro, 'Beto', 'Lo de la entrega')
  await join.getByText('Está en Sala principal.').waitFor()
  await join.getByRole('button', { name: 'Entrar', exact: true }).click()
  await beto.getByText('Caro entra a hablar contigo').waitFor()
  await mic(caro, 'Activar micro')
  await people(caro)
  await caro.getByRole('main').getByRole('button', { name: 'Hablar con Beto' }).click() // Already together: it only opens the microphone.
  await mic(caro, 'Silenciar')
  step('asomarse y entrar a su sala')

  // From a room: bringing someone, and talking apart.
  await hang(caro)
  await (await talk(beto, 'Ana', 'Ven un momento')).getByRole('button', { name: 'Invitar' }).click()
  const invited = ana.getByRole('alertdialog', { name: 'Beto te invita a Sala principal' })
  await invited.getByText('Ven un momento').waitFor()
  await invited.getByRole('button', { name: 'Unirme' }).click()
  await inRoom(ana, 2)
  await mic(ana, 'Silenciar')
  await hang(ana)
  const apart = await talk(beto, 'Caro', 'Algo aparte', 'Hablar aparte')
  await reviewed(beto, 'hablar-desde-sala')
  await apart.getByRole('button', { name: 'Llamar' }).last().click()
  await caro.getByRole('alertdialog', { name: 'Llamada de Beto' }).getByRole('button', { name: 'Hablar ahora' }).click()
  await inRoom(beto, 2)
  await hang(beto)
  await beto.getByRole('button', { name: 'Volver a Sala principal' }).click()
  await inRoom(beto, 1)
  await hang(caro)
  await hang(beto)
  step('traer a tu sala, hablar aparte y volver')

  // A private room of another team: knocking, and no chat for who is let in.
  const id = async (p: typeof ana) => (await api<Me>(t, p, 'GET', '/me')).user.id
  const { id: team } = await api<{ id: string }>(t, ana, 'POST', '/roles', { name: 'Dirección' })
  await api(t, ana, 'PUT', `/members/${await id(beto)}/roles`, { roles: [team] })
  await api(t, ana, 'POST', '/channels', { name: 'Consejo', type: 'voice', private: true, roles: [team] })
  await beto.getByRole('button', { name: /^Consejo/ }).first().click()
  await beto.getByRole('main').getByRole('button', { name: 'Entrar', exact: true }).click()
  await mic(beto, 'Silenciar')
  assert.equal(await caro.getByText('Consejo').count(), 0)
  await people(caro)
  await caro.getByText('En una sala privada').waitFor()
  const knock = await talk(caro, 'Beto', 'Necesito una decisión')
  await reviewed(caro, 'tocar-la-puerta')
  await knock.getByRole('button', { name: 'Tocar', exact: true }).click()
  const door = beto.getByRole('alertdialog', { name: 'Caro toca la puerta' })
  await door.getByText('Necesito una decisión').waitFor()
  await reviewed(beto, 'puerta')
  await door.getByRole('button', { name: 'Abrir' }).click()
  await inRoom(caro, 2)
  await mic(caro, 'Activar micro')
  await reviewed(caro, 'invitado-en-sala')
  assert.equal(await caro.getByRole('button', { name: 'Chat de la sala' }).count(), 0)
  await hang(caro)
  await hang(beto)
  step('tocar la puerta de una sala privada')
}, { guestGraceMs: 1500, sweepMs: 300 })
