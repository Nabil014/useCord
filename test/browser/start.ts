// From the landing page to an office with two people: what is inside, the first steps and the invitation.
import assert from 'node:assert/strict'
import { api, phone, reviewed } from '../support/actions.ts'
import { scenario, step, toGeneral } from '../support/browser.ts'

await scenario(async (t) => {
  const visitor = async () => {
    const page = await (await t.browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
    page.setDefaultTimeout(10_000)
    page.on('pageerror', (e) => t.errors.push(e.message))
    return page
  }
  const sign = async (page: typeof ana, name: string) => {
    await page.getByLabel('Nombre').fill(name)
    await page.getByLabel('Correo electrónico').fill(crypto.randomUUID() + '@example.com')
    await page.getByLabel('Contraseña', { exact: true }).fill('contraseña-de-prueba')
    await page.getByRole('button', { name: 'Crear cuenta' }).click()
  }
  const ana = await visitor()
  await ana.goto(t.base)
  await ana.getByRole('heading', { level: 1, name: 'La oficina de tu empresa en una pantalla' }).waitFor()
  await ana.waitForFunction(() => { const i = document.querySelector<HTMLImageElement>('picture img')!; return i.complete && i.naturalWidth > 0 })
  await reviewed(ana, 'portada')
  await ana.getByRole('link', { name: 'Entrar' }).first().click()
  await ana.getByRole('heading', { name: 'Hola de nuevo' }).waitFor()
  assert.equal(new URL(ana.url()).pathname, '/entrar')
  await ana.goBack()
  await ana.getByRole('link', { name: 'Tengo una invitación' }).first().click()
  await ana.getByRole('heading', { name: 'Crea tu cuenta' }).waitFor()
  const pocket = await phone(t, 'portada-movil')
  await pocket.page.goto(t.base)
  await pocket.page.getByRole('heading', { level: 1 }).waitFor()
  await pocket.check('portada')
  assert.deepEqual(pocket.review, [])
  await pocket.context.close()
  step('la portada lleva a entrar y a la invitación')

  await ana.goto(`${t.base}/#invite=${t.app.firstInvite}`)
  await ana.reload()
  await ana.getByRole('heading', { name: 'Abre tu oficina' }).waitFor()
  await sign(ana, 'Ana')
  await ana.getByLabel('Nombre', { exact: true }).fill('Brisa')
  await reviewed(ana, 'oficina-nombre')
  await ana.reload() // It goes on where it was.
  await ana.getByLabel('Nombre', { exact: true }).fill('Brisa')
  await ana.getByRole('button', { name: 'Seguir' }).click()
  for (const team of ['Diseño', 'Ventas', 'Soporte']) await ana.getByRole('button', { name: team, exact: true }).click()
  await ana.getByRole('button', { name: 'Soporte', exact: true }).click()
  await ana.getByLabel('Otro equipo').fill('Recursos Humanos')
  await ana.getByRole('button', { name: 'Añadir' }).click()
  await ana.getByRole('button', { name: 'Quitar Recursos Humanos' }).waitFor()
  await reviewed(ana, 'oficina-equipos')
  await ana.getByRole('button', { name: 'Abrir la oficina' }).click()
  await ana.getByRole('heading', { name: 'Brisa ya está abierta' }).waitFor()
  const link = await ana.getByLabel('Enlace de invitación').inputValue()
  await reviewed(ana, 'oficina-abierta')
  await ana.getByRole('button', { name: 'Entrar a la oficina' }).click()
  await toGeneral(ana)
  const menu = ana.getByRole('navigation', { name: 'Canales' })
  for (const name of [/^Diseño/, /^Ventas/, /^Recursos Humanos/, /^Anuncios/]) await menu.getByRole('button', { name }).first().waitFor()
  assert.equal(await menu.getByRole('button', { name: /^Soporte/ }).count(), 0)
  step('abrir la oficina: nombre, equipos y enlace')

  const beto = await visitor()
  await beto.goto(link)
  await beto.getByRole('heading', { name: 'Únete a Brisa' }).waitFor()
  await beto.getByText('Ana te invita.').waitFor()
  await reviewed(beto, 'invitacion')
  await sign(beto, 'Beto')
  await toGeneral(beto) // Without the first steps: the office is already open.
  await beto.goto(t.base + '/empezar')
  await beto.getByRole('heading', { name: 'Mi día' }).waitFor()
  step('entrar con la invitación de otra persona')

  const caro = await visitor()
  await caro.goto(t.base + '/#invite=ya-no-existe')
  await caro.getByRole('heading', { name: 'Esta invitación ya no sirve' }).waitFor()
  await reviewed(caro, 'invitacion-caducada')
  const { code } = await api<{ code: string }>(t, ana, 'POST', '/invites', {})
  await caro.getByLabel('Enlace o código de invitación').fill(`${t.base}/#invite=${code}`) // The whole link, as it was sent.
  await sign(caro, 'Caro')
  await toGeneral(caro)
  step('una invitación caducada se cambia por otra')
})
