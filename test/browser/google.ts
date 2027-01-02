// Run after building. Only the Google popup and its signing key are simulated.
import assert from 'node:assert/strict'
import { codeAt, stepOf } from '../../server/modules/auth/totp.ts'
import { problems } from '../support/a11y.ts'
import { googleSigner } from '../support/google-token.ts'
import { start, step } from '../support/browser.ts'

const signer = googleSigner('test')
const t = await start([], { googleClientId: 'test', googleKeys: signer.findKey })
try {
  const page = await t.browser.newPage({ viewport: { width: 375, height: 812 } })
  page.setDefaultTimeout(5000)
  await page.exposeFunction('signTestIdentity', (nonce: string) => signer.sign({ nonce }))
  await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({
    contentType: 'application/javascript', body: `
      window.google = { accounts: { id: {
        initialize(options) { this.config = options },
        renderButton(host) {
          const button = document.createElement('button')
          button.type = 'button'; button.style.minHeight = '40px'
          button.textContent = 'Continuar con Google'
          button.onclick = async () => this.config.callback({ credential: await window.signTestIdentity(this.config.nonce) })
          host.append(button)
        }
      } } }`,
  }))
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  const google = () => click('Continuar con Google')
  await page.goto(t.base + '/#invite=' + t.app.firstInvite)
  await page.getByLabel('Correo electrónico').waitFor()
  // The real button is a light frame, and a dark scheme would put a white box behind it.
  assert.equal(await page.locator('.google-button').evaluate(el => getComputedStyle(el).colorScheme), 'light')
  assert.deepEqual(await problems(page, { touch: true }), [])
  await google()
  await page.getByLabel('Correo electrónico').waitFor({ state: 'detached' })
  assert.deepEqual(await problems(page, { touch: true }), [])
  await page.getByLabel('Nombre').fill('Olga')
  await click('Crear cuenta')
  await click('Ahora no')
  await page.setViewportSize({ width: 1280, height: 900 })
  await click('Mi cuenta')
  await page.getByText('Google · olga@example.com').waitFor()
  await click('Configurar')
  await google()
  const secret = (await page.locator('code.secret').innerText()).replace(/\s/g, '')
  await page.getByLabel('Código de 6 cifras').fill(codeAt(secret, stepOf()))
  await click('Activar')
  const backup = await page.getByRole('list', { name: 'Códigos de respaldo' }).locator('code').first().innerText()
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar', exact: true }).click()
  await click('Mi cuenta')
  await click('Cerrar sesión')
  await page.getByRole('link', { name: 'Entrar' }).first().click()
  await google()
  await page.getByLabel('Código de verificación').fill(backup)
  assert.deepEqual(await problems(page), [])
  await click('Entrar')
  await click('Mi cuenta')
  await click('Desactivar dos pasos')
  await google()
  await page.getByRole('button', { name: 'Configurar' }).waitFor()
  step('Google simulado, invitación y verificación en dos pasos')
} finally {
  await t.stop()
}
