// Run after building. Only the Google popup and its signing key are simulated.
import assert from 'node:assert/strict'
import { generateKeyPair, SignJWT } from 'jose'
import { codeAt, stepOf } from '../server/totp.ts'
import { problems } from './a11y.ts'
import { start, step } from './harness.ts'

const { publicKey, privateKey } = await generateKeyPair('RS256')
const t = await start([], { googleClientId: 'test', googleKeys: async () => publicKey })
try {
  const page = await t.browser.newPage({ viewport: { width: 375, height: 812 } })
  page.setDefaultTimeout(5000)
  await page.exposeFunction('signTestIdentity', (nonce: string) => new SignJWT({
    nonce, email: 'olga@example.com', email_verified: true, sub: 'olga-id',
  }).setIssuer('https://accounts.google.com').setAudience('test').setIssuedAt().setExpirationTime('5m')
    .setProtectedHeader({ alg: 'RS256' }).sign(privateKey))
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
  assert.deepEqual(await problems(page, { touch: true }), [])
  await google()
  await page.getByLabel('Correo electrónico').waitFor({ state: 'detached' })
  assert.deepEqual(await problems(page, { touch: true }), [])
  await page.getByLabel('Nombre').fill('Olga')
  await click('Crear cuenta')
  await page.setViewportSize({ width: 1280, height: 900 })
  await click('Mi cuenta')
  await page.getByText('Google · olga@example.com').waitFor()
  await click('Configurar')
  await google()
  const secret = (await page.locator('code.secret').innerText()).replace(/\s/g, '')
  await page.getByLabel('Código de 6 cifras').fill(codeAt(secret, stepOf()))
  await click('Activar')
  const backup = await page.getByRole('list', { name: 'Códigos de respaldo' }).locator('code').first().innerText()
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click()
  await page.locator('nav footer').getByRole('button', { name: 'Salir' }).click()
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
