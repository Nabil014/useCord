// The end of the day: concentrating, the report and how the team is going.
import assert from 'node:assert/strict'
import { api, phone, reviewed } from '../support/actions.ts'
import { scenario, step } from '../support/browser.ts'
import type { Me, Role } from '../../shared/schema.ts'

await scenario(async (t) => {
  const ana = await t.person('Ana', t.app.firstInvite!)
  const beto = await t.person('Beto', await t.invite(ana))
  const day = (p: typeof ana) => p.getByRole('navigation', { name: 'Canales' }).getByRole('button', { name: /^Mi día/ })
  const part = (p: typeof ana, name: string) => p.getByRole('region', { name, exact: true })
  const me = await api<Me>(t, ana, 'GET', '/me'), him = me.members.find((m) => m.name === 'Beto')!.id
  const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

  await day(beto).click()
  await beto.getByRole('button', { name: 'Concentrarme 1 hora' }).click()
  await beto.getByText(/Nadie te interrumpe hasta/).waitFor()
  await ana.locator('.member', { hasText: 'Beto' }).getByText('En concentración').waitFor()
  await reviewed(beto, 'concentrado')
  await beto.getByRole('button', { name: 'general', exact: true }).click()
  await api(t, ana, 'POST', '/requests', { kind: 'question', to: him, text: '¿Qué color lleva?' })
  await day(beto).getByText('1', { exact: false }).waitFor()
  assert.equal(await beto.getByText('Ana tiene una duda').count(), 0)
  await api(t, ana, 'POST', '/requests', { kind: 'blocker', to: him, text: 'No arranca el servidor' })
  await beto.getByText('Ana está bloqueado').waitFor() // This one does get through.
  await day(beto).click()
  await beto.getByRole('button', { name: 'Terminar concentración' }).click()
  await ana.getByText('En concentración').waitFor({ state: 'detached' })
  step('concentrarse: solo pasa un bloqueo')

  await beto.getByRole('article', { name: 'Bloqueo de Ana' }).getByRole('button', { name: 'Ya está resuelto' }).click()
  await beto.getByRole('article', { name: 'Bloqueo de Ana' }).waitFor({ state: 'detached' })
  await api(t, beto, 'POST', '/tasks', { text: 'Revisar los permisos de los canales', due: today })
  await beto.getByRole('button', { name: 'Reporte del día' }).click()
  const report = beto.getByRole('dialog', { name: 'Reporte del día' })
  assert.equal(await report.getByLabel('Qué hiciste (una cosa por línea)').inputValue(), 'Desbloquear (Ana): No arranca el servidor')
  await report.getByLabel('Qué hiciste (una cosa por línea)').fill('Desbloquear (Ana): No arranca el servidor\nDiseñar «Mi equipo»')
  await report.getByLabel('Qué sigue').fill('Terminar los comunicados')
  await report.getByLabel('Qué te bloquea').fill('Falta la clave del servidor de pruebas')
  await reviewed(beto, 'reporte')
  await report.getByRole('button', { name: 'Enviar' }).click()
  await beto.getByRole('button', { name: 'Corregir mi reporte' }).waitFor()
  step('el reporte se arma solo y se puede corregir')

  await day(ana).click()
  await ana.getByRole('button', { name: 'Mi equipo' }).click()
  assert.equal(new URL(ana.url()).pathname, '/equipo')
  await part(ana, 'Reportes del día').getByText('Terminar los comunicados').waitFor()
  await part(ana, 'Reportes del día').getByText('Sin reporte: Ana.').waitFor()
  await part(ana, 'Esperan respuesta').getByText('Duda').waitFor()
  await part(ana, 'Vence hoy').getByText('Revisar los permisos de los canales').waitFor()
  await reviewed(ana, 'equipo')
  await api(t, beto, 'PUT', '/reports/' + today, { did: ['Otra cosa'] })
  await part(ana, 'Reportes del día').getByText('Otra cosa').waitFor() // By itself.
  await ana.getByRole('button', { name: 'Día anterior' }).click()
  await ana.getByText('Nadie envió su reporte ese día.').waitFor()
  await ana.reload()
  await part(ana, 'Reportes del día').getByText('Otra cosa').waitFor()
  // With teams, each one starts on theirs.
  const role = await api<Role>(t, ana, 'POST', '/roles', { name: 'Diseño' })
  await api(t, ana, 'PUT', `/members/${him}/roles`, { roles: [role.id] })
  await ana.getByRole('combobox', { name: 'Equipo' }).selectOption('Diseño')
  await part(ana, 'Reportes del día').getByText('Otra cosa').waitFor()
  assert.equal(await ana.getByText('Sin reporte').count(), 0)
  const { context, page: hand, review, check } = await phone(t, 'móvil', { storageState: await ana.context().storageState() })
  await hand.goto(t.base + '/equipo')
  await part(hand, 'Reportes del día').getByText('Otra cosa').waitFor()
  await check('equipo')
  assert.deepEqual(review, [])
  await context.close()
  step('Mi equipo: reportes, quién espera y qué vence')
})
