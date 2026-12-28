import assert from 'node:assert/strict'
import { test } from 'node:test'
import { generateKeyPair, SignJWT } from 'jose'
import { startApi } from './api-harness.ts'
import { codeAt, stepOf } from '../server/totp.ts'

test('local email is required, normalized, private and usable for login', async t => {
  const { call, admin, close } = await startApi()
  t.after(close)
  assert.equal((await call(null, 'GET', '/api/google')).data.clientId, null)
  const invite = (await call(admin, 'POST', '/api/invites', { uses: 2 })).data.code
  const body = { invite, name: 'Pedro', password: 'password3' }
  for (const email of [undefined, 'bad']) {
    assert.equal((await call(null, 'POST', '/api/register', { ...body, email })).status, 400)
  }
  const email = 'Pedro@example.com'
  const { cookie } = await call(null, 'POST', '/api/register', { ...body, email })
  assert.equal((await call(cookie, 'GET', '/api/me')).data.user.email, email.toLowerCase())
  assert.equal((await call(null, 'POST', '/api/register', { ...body, name: 'Otro', email: email.toLowerCase() })).status, 409)
  assert.equal((await call(null, 'POST', '/api/login', { name: email, password: body.password })).status, 200)
  assert.ok(!JSON.stringify((await call(admin, 'GET', '/api/me')).data).includes(email.toLowerCase()))
})

test('Google verifies signed identity, invitation, browser binding and two steps', async t => {
  const { privateKey, publicKey } = await generateKeyPair('RS256')
  const { call, admin, close } = await startApi({ googleClientId: 'client', googleKeys: async () => publicKey })
  t.after(close)
  const invite = (await call(admin, 'POST', '/api/invites', { uses: 1 })).data.code
  const registration = { name: 'Olga', invite }
  const proof = async (claims = {}) => {
    const { data, cookie } = await call(null, 'GET', '/api/google')
    const credential = await new SignJWT({
      sub: 'google-id', email: 'olga@example.com', email_verified: true, nonce: data.nonce,
      iss: 'https://accounts.google.com', aud: 'client', ...claims,
    }).setProtectedHeader({ alg: 'RS256' }).setIssuedAt().setExpirationTime('5m').sign(privateKey)
    return { cookie, credential, login: (extra = {}) => call(cookie, 'POST', '/api/google', { credential, ...extra }) }
  }
  for (const claims of [{ aud: 'other' }, { email_verified: false }, { iss: 'other' }, { nonce: '0'.repeat(64) }]) {
    assert.equal((await (await proof(claims)).login({ registration })).status, 401)
  }
  const first = await proof()
  assert.equal((await call(null, 'POST', '/api/google', { credential: first.credential, registration })).status, 401)
  assert.equal((await first.login()).status, 403)
  assert.equal((await first.login({ registration: { ...registration, invite: 'bad' } })).status, 403)
  const session = await first.login({ registration })
  assert.equal(session.status, 201)
  assert.equal((await first.login()).status, 401)
  const { user, members } = (await call(session.cookie, 'GET', '/api/me')).data
  assert.equal(user.email, 'olga@example.com')
  assert.equal(user.google, true)
  assert.ok(!JSON.stringify(members).includes('olga@example.com'))
  assert.ok(!JSON.stringify(members).includes('google-id'))
  const setup = async (sub: string) => {
    const { cookie, credential } = await proof({ sub })
    return call(session.cookie + '; ' + cookie, 'POST', '/api/me/2fa/setup', { credential })
  }
  assert.equal((await setup('other')).status, 403)
  const { secret } = (await setup('google-id')).data
  const { codes } = (await call(session.cookie, 'POST', '/api/me/2fa/enable', { code: codeAt(secret, stepOf()) })).data
  const next = await proof()
  const pending = await next.login()
  assert.equal(pending.data.needCode, true)
  assert.equal(pending.cookie, '')
  assert.equal((await next.login({ code: 'incorrecto' })).status, 401)
  assert.equal((await next.login({ code: codes[0] })).status, 200)
  assert.equal((await (await proof()).login({ code: codes[0] })).status, 401)
  assert.equal((await call(admin, 'DELETE', '/api/members/' + user.id)).status, 200)
  assert.equal((await (await proof()).login()).status, 403)
})
