import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHmac } from 'node:crypto'
import { startApi } from '../support/api.ts'
import { googleSigner } from '../support/google-token.ts'
import { googleKeyFinder, verifyGoogle } from '../../server/modules/auth/google-token.ts'
import { codeAt, stepOf } from '../../server/modules/auth/totp.ts'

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
  const { sign, findKey } = googleSigner('client')
  const { call, admin, close } = await startApi({ googleClientId: 'client', googleKeys: findKey })
  t.after(close)
  const invite = (await call(admin, 'POST', '/api/invites', { uses: 1 })).data.code
  const registration = { name: 'Olga', invite }
  const proof = async (claims = {}) => {
    const { data, cookie } = await call(null, 'GET', '/api/google')
    const credential = sign({ sub: 'google-id', nonce: data.nonce, ...claims })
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

test('only a fresh token signed by Google with RS256 is accepted', async () => {
  const { sign, findKey, publicKey } = googleSigner('client')
  const nonce = 'n'.repeat(64)
  const now = Math.floor(Date.now() / 1000)
  const check = (token: string) => verifyGoogle(token, 'client', findKey)
  const good = sign({ nonce })
  assert.equal((await check(good)).sub, 'olga-id')
  assert.equal((await check(sign({ nonce, iat: now + 30 }))).sub, 'olga-id')

  const [header, , signature] = good.split('.') as [string, string, string]
  const [, otherPayload] = sign({ nonce, sub: 'otra' }).split('.')
  const encode = (data: object) => Buffer.from(JSON.stringify(data)).toString('base64url')
  const hmac = encode({ alg: 'HS256', kid: 'test' }) + '.' + otherPayload
  const bad = {
    'changed payload': `${header}.${otherPayload}.${signature}`,
    'no signature': good.slice(0, good.lastIndexOf('.') + 1),
    'alg none': `${encode({ alg: 'none', kid: 'test' })}.${otherPayload}.${signature}`,
    'public key used as an HMAC secret': hmac + '.' + createHmac('sha256', publicKey.export({ type: 'spki', format: 'pem' })).update(hmac).digest('base64url'),
    'another algorithm': sign({ nonce }, { alg: 'RS512' }),
    'signed by someone else': googleSigner('client').sign({ nonce }),
    'unknown key': sign({ nonce }, { kid: 'otra' }),
    'critical extension': sign({ nonce }, { crit: ['exp'] }),
    'expired': sign({ nonce, exp: now - 1 }),
    'no expiry': sign({ nonce, exp: undefined }),
    'too old': sign({ nonce, iat: now - 660 }),
    'from the future': sign({ nonce, iat: now + 120 }),
    'other client': sign({ nonce, aud: 'other' }),
    'other issuer': sign({ nonce, iss: 'other' }),
    'extra part': good + '.x',
    'not a token': 'hola',
  }
  for (const [name, token] of Object.entries(bad)) await assert.rejects(check(token), name)
})

test('Google keys are cached and asked for again when the id is unknown', async t => {
  const { publicKey } = googleSigner('client')
  let kid = 'one'
  let ok = true
  const fetched = t.mock.method(globalThis, 'fetch', async () => ok
    ? Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid }] }) : new Response('', { status: 503 }))
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const find = googleKeyFinder()
  ok = false
  await assert.rejects(find('one'))
  ok = true
  const [first, second] = await Promise.all([find('one'), find('one')])
  assert.ok(first?.equals(publicKey) && second?.equals(publicKey))
  assert.equal(fetched.mock.callCount(), 2)
  kid = 'two'
  assert.equal(await find('two'), undefined)
  assert.equal(fetched.mock.callCount(), 2)
  t.mock.timers.tick(31_000)
  assert.ok(await find('two'))
  assert.equal(await find('one'), undefined)
  assert.equal(fetched.mock.callCount(), 3)
  t.mock.timers.tick(601_000)
  assert.ok(await find('two'))
  assert.equal(fetched.mock.callCount(), 4)
})
