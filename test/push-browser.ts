// Notices with the app closed, in Chrome. Chrome's own delivery is replaced: the server's notice goes straight to the
// service worker, so this needs no internet. Needs `npm run build`.
// Run it alone: on a Mac, another Chrome that opens meanwhile makes this one forget its notices.
import assert from 'node:assert/strict'
import { randomBytes, createECDH } from 'node:crypto'
import { join } from 'node:path'
import type { CDPSession } from 'playwright-core'
import { problems } from './a11y.ts'
import { shots, start, step } from './harness.ts'

let worker: { cdp: CDPSession; origin: string; registrationId: string } | undefined
let delivered = 0
const t = await start([], { sendPush: async (_device, data) => {
  assert.ok(worker)
  await worker.cdp.send('ServiceWorker.deliverPushMessage', { origin: worker.origin, registrationId: worker.registrationId, data })
  // Chrome also forgets a notice if the list is read while it is still being shown.
  await new Promise((r) => setTimeout(r, 400))
  delivered++
} })
try {
  const ana = await t.person('Ana', t.app.firstInvite!)
  const beto = await t.person('Beto', await t.invite(ana))
  const keys = { p256dh: createECDH('prime256v1').generateKeys('base64url'), auth: randomBytes(16).toString('base64url') }
  await beto.context().grantPermissions(['camera', 'microphone', 'notifications'], { origin: t.base })
  // A private window can't subscribe for real, and the test decides when the page is out of sight.
  await beto.context().addInitScript((keys) => {
    const subscription = { options: {}, toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/beto', keys }), unsubscribe: async () => true }
    PushManager.prototype.subscribe = async () => subscription as unknown as PushSubscription
    PushManager.prototype.getSubscription = async () => null
    let hidden = false
    Object.defineProperty(document, 'hidden', { get: () => hidden })
    Object.assign(window, { hide: (on: boolean) => { hidden = on; document.dispatchEvent(new Event('visibilitychange')) } })
  }, keys)
  await beto.reload()
  const hide = (on: boolean) => beto.evaluate((on) => (window as unknown as { hide: (on: boolean) => void }).hide(on), on)
  const notices = () => beto.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ title: n.title, body: n.body })))
  const until = async (what: string, check: () => Promise<boolean> | boolean) => {
    for (let i = 0; i < 200; i++) { if (await check()) return; await beto.waitForTimeout(50) }
    assert.fail(`no llegó: ${what}`)
  }
  const say = async (text: string) => {
    await ana.getByLabel('Mensaje', { exact: true }).fill(text)
    await ana.getByLabel('Mensaje', { exact: true }).press('Enter')
    await ana.locator('.message, article, li').getByText(text).first().waitFor()
  }

  const cdp = await beto.context().newCDPSession(beto)
  cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
    for (const r of registrations) if (!r.isDeleted) worker = { cdp, origin: t.base, registrationId: r.registrationId }
  })
  await cdp.send('ServiceWorker.enable')
  await beto.getByRole('button', { name: 'Activar avisos' }).click()
  await beto.getByRole('button', { name: 'Activar avisos' }).waitFor({ state: 'hidden' })
  await until('el registro', () => !!worker)
  step('activar los avisos')

  await say('hola @Beto, a la vista')
  await beto.getByText('hola @Beto, a la vista').waitFor()
  assert.equal(delivered, 0)
  await hide(true)
  await say('hola @Beto, escondido')
  await until('el aviso', () => delivered === 1)
  assert.deepEqual(await notices(), [{ title: 'Ana en #general', body: 'hola @Beto, escondido' }])
  await say('otra vez, @Beto, va')
  await until('el segundo aviso', () => delivered === 2)
  assert.deepEqual(await notices(), [{ title: 'Ana en #general', body: 'otra vez, @Beto, va' }]) // One per chat, and none from the page.
  await hide(false)
  await until('que se retire al leerlo', async () => !(await notices()).length)
  step('avisa solo si la página no está a la vista, y se retira al leer')

  // Pressing a notice opens its chat, in the open page or in a new one.
  const made = await ana.request.post(t.base + '/api/channels', { data: { name: 'planes', type: 'text' } })
  assert.equal(made.status(), 201)
  const { id } = await made.json() as { id: string }
  await beto.getByRole('navigation', { name: 'Canales' }).getByRole('button', { name: /planes/ }).first().waitFor()
  const heading = beto.getByRole('heading', { level: 2, name: 'planes' })
  assert.equal(await heading.count(), 0)
  const sw = beto.context().serviceWorkers()[0]!
  await sw.evaluate((channel) => {
    const notification = { close() {}, data: { channel } }
    dispatchEvent(Object.assign(new Event('notificationclick'), { notification, waitUntil: (work: Promise<unknown>) => work.catch(() => {}) }))
  }, id)
  await heading.waitFor()
  await beto.goto(`${t.base}/?canal=${id}`)
  await heading.waitFor()
  assert.equal(new URL(beto.url()).search, '')
  step('al pulsar el aviso se abre su chat')

  await hide(true)
  const betoId = (await (await beto.request.get(t.base + '/api/me')).json()).user.id as string
  await ana.request.post(`${t.base}/api/direct/${betoId}`)
  await ana.getByRole('button', { name: 'Mensajes privados' }).click()
  await ana.getByRole('region', { name: 'Mensajes privados' }).getByRole('button', { name: /Beto/ }).click()
  await ana.getByRole('button', { name: 'Llamar' }).click()
  await until('el aviso de llamada', () => delivered === 3)
  assert.deepEqual((await notices()).map((n) => n.title), ['Ana te está llamando'])
  await beto.getByRole('alertdialog', { name: 'Llamada de Ana' }).waitFor()
  await ana.getByRole('main').getByRole('button', { name: 'Salir', exact: true }).click()
  await until('la llamada perdida', () => delivered === 4)
  assert.deepEqual((await notices()).map((n) => n.title), ['Llamada perdida de Ana'])
  await hide(false)
  step('llamada privada: avisa y, si nadie contesta, queda como perdida')

  await beto.getByRole('button', { name: 'Mi perfil' }).click()
  await beto.getByRole('button', { name: 'Todos los ajustes' }).click()
  const group = beto.getByRole('group', { name: 'Avisos' })
  if (shots) await group.scrollIntoViewIfNeeded().then(() => beto.screenshot({ path: join(shots!, 'avisos.png') }))
  const text = group.getByLabel('Mostrar el texto del mensaje')
  await text.click()
  await until('el cambio', async () => !(await text.isChecked()) && text.isEnabled())
  await group.getByRole('button', { name: 'Enviar aviso de prueba' }).click()
  await group.getByText('Aviso enviado.').waitFor()
  await until('el aviso de prueba', () => delivered === 5)
  assert.ok((await notices()).some((n) => n.body === 'Los avisos funcionan en este dispositivo.'))
  assert.deepEqual(await problems(beto), [])
  await hide(true)
  await say('esto, @Beto, es secreto')
  await until('el aviso sin texto', () => delivered === 6)
  assert.ok((await notices()).some((n) => n.body === 'Mensaje nuevo'))
  await group.getByLabel('Avisos en este dispositivo').click()
  await group.getByRole('button', { name: 'Enviar aviso de prueba' }).waitFor({ state: 'hidden' })
  await say('a @Beto ya no avisa')
  await beto.waitForTimeout(800)
  assert.equal(delivered, 6)
  assert.ok(!(await notices()).some((n) => n.body.includes('ya no avisa')))
  await beto.reload()
  assert.equal(await beto.getByRole('button', { name: 'Activar avisos' }).count(), 0) // They said no: it isn't offered again.
  step('ajustes: sin texto, aviso de prueba y desactivar')

  assert.deepEqual(t.errors, [])
} catch (error) {
  await t.dump()
  throw error
} finally { await t.stop() }
