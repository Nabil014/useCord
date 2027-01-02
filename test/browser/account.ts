// Password, two steps, recovering the account and the admin log.
import assert from 'node:assert/strict'
import { codeAt, stepOf } from '../../server/modules/auth/totp.ts'
import { open, phone } from '../support/actions.ts'
import { scenario, step } from '../support/browser.ts'

await scenario(async (t) => {
  const ana = await t.person('Ana', t.app.firstInvite!)
  const beto = await t.person('Beto', await t.invite(ana))

  await open(beto, 'Mi cuenta')
  const account = beto.getByRole('dialog', { name: 'Mi cuenta' })
  const password = account.getByRole('form', { name: 'Contraseña', exact: true })
  await password.getByLabel('Contraseña actual', { exact: true }).fill('contraseña-de-prueba')
  await password.getByLabel('Contraseña nueva', { exact: true }).fill('otra-clave-de-prueba')
  await password.getByRole('button', { name: 'Cambiar contraseña' }).click()
  await account.getByText('Contraseña cambiada.').waitFor()
  const twoStep = account.getByRole('form', { name: 'Verificación en dos pasos' })
  await twoStep.getByLabel('Contraseña actual', { exact: true }).fill('otra-clave-de-prueba')
  await twoStep.getByRole('button', { name: 'Configurar' }).click()
  const secret = (await account.locator('code.secret').innerText()).replace(/\s/g, '')
  await account.getByLabel('Código de 6 cifras').fill(codeAt(secret, stepOf()))
  await account.getByRole('button', { name: 'Activar' }).click()
  await account.getByRole('list', { name: 'Códigos de respaldo' }).waitFor()
  const backup = await account.getByRole('list', { name: 'Códigos de respaldo' }).locator('code').allInnerTexts()
  assert.equal(backup.length, 8)
  await account.getByRole('button', { name: 'Cerrar', exact: true }).click()

  const signIn = async (p: typeof ana, secretCode: string, pass: string) => {
    await p.getByLabel('Nombre').fill('Beto')
    await p.getByLabel('Contraseña', { exact: true }).fill(pass)
    await p.getByRole('button', { name: 'Entrar' }).click()
    await p.getByLabel('Código de verificación').fill(secretCode)
    await p.getByRole('button', { name: 'Entrar' }).click()
    await p.locator('nav footer .me').waitFor({ state: 'attached' })
  }
  await beto.getByRole('button', { name: 'Mi cuenta' }).click()
  await account.getByRole('button', { name: 'Cerrar sesión' }).click()
  await account.waitFor({ state: 'detached' })
  await signIn(beto, codeAt(secret, stepOf() + 1), 'otra-clave-de-prueba')
  step('cambiar contraseña y entrar en dos pasos')

  await ana.getByRole('button', { name: 'Gestionar a Beto' }).click({ force: true })
  await ana.getByRole('button', { name: 'Crear enlace de recuperación' }).click()
  const link = await ana.getByLabel('Enlace de recuperación').inputValue()
  await ana.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click()
  const { context, page: mobile, review, check } = await phone(t, 'móvil')
  await mobile.goto(link)
  await mobile.getByLabel('Contraseña nueva', { exact: true }).fill('tercera-clave-de-prueba')
  await check('recuperar')
  await mobile.getByRole('button', { name: 'Cambiar contraseña' }).click()
  await mobile.getByText('Contraseña cambiada. Ya puedes entrar.').waitFor()
  await check('entrar')
  await signIn(mobile, backup[0]!, 'tercera-clave-de-prueba')
  await context.close()
  assert.deepEqual(review, [])
  step('recuperar la cuenta con un enlace y un código de respaldo')

  await ana.getByRole('button', { name: 'Gestionar a Beto' }).click({ force: true })
  await ana.getByRole('button', { name: 'Quitar verificación en dos pasos' }).click()
  await ana.getByRole('button', { name: 'Quitar verificación en dos pasos' }).waitFor({ state: 'detached' })
  await ana.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click()
  await open(ana, 'Registro')
  await ana.getByRole('dialog').getByText(/Creó un enlace de recuperación: Beto/).waitFor()
  await ana.getByRole('dialog').getByText(/Quitó la verificación en dos pasos: Beto/).waitFor()
  await open(ana, 'Cerrar')
  step('registro de administración')
})
