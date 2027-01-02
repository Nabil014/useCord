// Profiles, passwords, two-step verification and the administrators' log.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import type { LogEntry, Me } from '../../shared/schema.ts'
import { codeAt, stepOf, verify } from '../../server/modules/auth/totp.ts'
import { startApi, until, type Api } from '../support/api.ts'

let api: Api, admin: string, beto: string, betoId: string, adminId: string
const me = async (cookie: string): Promise<Me> => (await api.call(cookie, 'GET', '/api/me')).data
const login = (name: string, password: string, code?: string) => api.call(null, 'POST', '/api/login', { name, password, code })

before(async () => {
  api = await startApi()
  admin = api.admin
  beto = await api.join('Beto')
  betoId = (await me(beto)).user.id
  adminId = (await me(admin)).user.id
})
after(() => api.close())

test('only admins can change the server profile and photos require a session', async () => {
  const update = (cookie: string, name: string, photo?: string | null) =>
    api.call(cookie, 'PATCH', '/api/server', { name, photo })
  const photo = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString('base64')
  assert.equal((await update(beto, 'Otro', photo)).status, 403)
  assert.equal((await update(admin, '  ')).status, 400)
  assert.equal((await update(admin, 'Otro', 'YWJj')).status, 400)
  assert.equal((await me(beto)).server.name, 'useCord')
  assert.equal((await update(admin, 'Sur', photo)).status, 200)
  assert.equal((await api.call(null, 'GET', '/api/server/avatar')).status, 401)
  await update(admin, 'Norte')
  assert.deepEqual((await me(beto)).server, { name: 'Norte', avatar: 1, theme: 'classic' })
  assert.equal((await api.call(beto, 'GET', '/api/server/avatar')).status, 200)
  await update(admin, 'Norte', null)
  assert.equal((await api.call(beto, 'GET', '/api/server/avatar')).status, 404)
})

test('the theme of the server: only admins, only known ones, and a new name keeps it', async () => {
  const update = (cookie: string, body: object) => api.call(cookie, 'PATCH', '/api/server', { name: 'Norte', ...body })
  assert.equal((await update(beto, { theme: 'abisal' })).status, 403)
  assert.equal((await update(admin, { theme: 'otro' })).status, 400)
  assert.equal((await update(admin, { theme: 'abisal' })).status, 200)
  await update(admin, { name: 'Sur' })
  assert.deepEqual((await me(beto)).server, { name: 'Sur', avatar: 0, theme: 'abisal' })
})

test('codes match the published examples and work once', () => {
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ' // RFC 6238, "12345678901234567890"
  assert.equal(codeAt(secret, stepOf(59_000)), '287082')
  assert.equal(codeAt(secret, stepOf(1_111_111_109_000)), '081804')
  const step = verify(secret, '287082', 0, 59_000)!
  assert.equal(verify(secret, '287082', step, 59_000), null)
  assert.equal(verify(secret, '287082', 0, 200_000), null)
})

test('profile: name, status and a photo that really is one', async () => {
  assert.equal((await api.call(beto, 'PATCH', '/api/me', { name: 'ana', status: '' })).status, 409)
  assert.equal((await api.call(beto, 'PATCH', '/api/me', { name: 'Beto B.', status: 'En la daily' })).status, 200)
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
  const put = (data: Buffer) => api.call(beto, 'PUT', '/api/me/avatar', data, { 'content-type': 'image/png' })
  assert.equal((await put(Buffer.from('<svg onload=alert(1)>'))).status, 400)
  assert.equal((await put(Buffer.alloc(1_100_000))).status, 413)
  assert.equal((await put(png)).status, 200)
  const shown = (await me(admin)).members.find((m) => m.id === betoId)!
  assert.deepEqual([shown.name, shown.status, shown.avatar], ['Beto B.', 'En la daily', 1])
  const got = await api.call(admin, 'GET', `/api/avatars/${betoId}`)
  assert.deepEqual([got.status, got.headers.get('content-type')], [200, 'application/octet-stream'])
  assert.equal((await api.call(null, 'GET', `/api/avatars/${betoId}`)).status, 401)
  await api.call(beto, 'DELETE', '/api/me/avatar')
  assert.equal((await api.call(admin, 'GET', `/api/avatars/${betoId}`)).status, 404)
  assert.equal((await api.call(beto, 'PATCH', '/api/me', { name: 'Beto', status: '', availability: 'dnd' })).status, 200)
  assert.equal((await api.call(beto, 'PATCH', '/api/me', { name: 'Beto', status: '', availability: 'fiesta' })).status, 400)
  assert.equal((await api.call(beto, 'PATCH', '/api/me', { name: 'Beto', status: '' })).status, 200) // Not sent: it stays.
  assert.equal((await api.call(beto, 'GET', '/api/me')).data.members.find((m: { name: string }) => m.name === 'Beto').availability, 'dnd')
})

test('profile: animated photos are separate from banners and keep their own size limit', async () => {
  const put = (data: Buffer) => api.call(beto, 'PUT', '/api/me/avatar', data, { 'content-type': 'image/gif' })
  const gif = await readFile('public/banners/abisal.gif')
  assert.equal((await put(gif)).status, 200)
  assert.equal((await put(Buffer.from('GIF89a'))).status, 400)
  assert.equal((await put(Buffer.concat([gif, Buffer.alloc(5 * 1048576)]))).status, 413)
  assert.equal((await put(await readFile('public/banners/neon.webp'))).status, 200)
  const shown = (await me(admin)).members.find(m => m.id === betoId)!
  assert.deepEqual([shown.avatar, shown.banner], [2, 0])
  await api.call(beto, 'DELETE', '/api/me/avatar')
  assert.equal((await api.call(admin, 'GET', `/api/avatars/${betoId}`)).status, 404)
})

test('profile: a banner and two colors', async () => {
  const shown = async () => (await me(admin)).members.find((m) => m.id === betoId)!
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
  const put = (data: Buffer) => api.call(beto, 'PUT', '/api/me/banner', data, { 'content-type': 'image/png' })
  assert.equal((await put(Buffer.from('<svg onload=alert(1)>'))).status, 400)
  assert.equal((await put(Buffer.alloc(10_500_000))).status, 413)
  assert.equal((await shown()).banner, 0)
  assert.equal((await put(Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(2_000_000)]))).status, 200) // Animated ones weigh more.
  assert.equal((await put(png)).status, 200)
  assert.ok((await shown()).banner > 0)
  const got = await api.call(admin, 'GET', `/api/banners/${betoId}`)
  assert.deepEqual([got.status, got.headers.get('content-type')], [200, 'application/octet-stream'])
  assert.equal((await api.call(null, 'GET', `/api/banners/${betoId}`)).status, 401)
  assert.equal((await api.call(admin, 'GET', `/api/avatars/${betoId}`)).status, 404) // The photo is another file.
  await api.call(beto, 'DELETE', '/api/me/banner')
  assert.equal((await api.call(admin, 'GET', `/api/banners/${betoId}`)).status, 404)

  const colors = (body: object) => api.call(beto, 'PUT', '/api/me/colors', body)
  assert.equal((await colors({ color: '#112233' })).status, 400)
  assert.equal((await colors({ color: '#112233', accent: 'red;background:url(//x)' })).status, 400)
  assert.equal((await colors({ color: '#112233', accent: '#AABBCC' })).status, 200)
  assert.deepEqual([(await shown()).color, (await shown()).accent, (await shown()).banner], ['#112233', '#AABBCC', 0])
  await api.call(beto, 'DELETE', '/api/me/colors')
  assert.deepEqual([(await shown()).color, (await shown()).accent], [null, null])
})

test('profile: how the name is drawn and the frame of the photo', async () => {
  const shown = async () => { const m = (await me(admin)).members.find((m) => m.id === betoId)!; return [m.lettering, m.frame] }
  const look = (body: object, who: string | null = beto) => api.call(who, 'PUT', '/api/me/look', body)
  assert.deepEqual(await shown(), ['normal', 'none'])
  assert.equal((await look({ lettering: 'pixel' })).status, 400)
  assert.equal((await look({ lettering: 'pixel" onclick="x', frame: 'cord' })).status, 400)
  assert.equal((await look({ lettering: 'pixel', frame: 'cord' }, null)).status, 401)
  assert.deepEqual(await shown(), ['normal', 'none'])
  assert.equal((await look({ lettering: 'pixel', frame: 'cord' })).status, 200)
  assert.deepEqual(await shown(), ['pixel', 'cord'])
})

test('changing the password closes the other sessions', async () => {
  const other = (await login('Beto', 'password2')).cookie
  const ws = await api.socket(other)
  const closed = new Promise<number>((r) => ws.on('close', r))
  assert.equal((await api.call(beto, 'POST', '/api/me/password', { current: 'nope', next: 'password3' })).status, 403)
  assert.equal((await api.call(beto, 'POST', '/api/me/password', { current: 'password2', next: 'password3' })).status, 200)
  assert.equal(await closed, 4001)
  assert.equal((await api.call(other, 'GET', '/api/me')).status, 401)
  assert.equal((await api.call(beto, 'GET', '/api/me')).status, 200) // This one stays.
})

test('a recovery link works once and only an administrator makes it', async () => {
  assert.equal((await api.call(beto, 'POST', `/api/members/${adminId}/reset`)).status, 403)
  const first = (await api.call(admin, 'POST', `/api/members/${betoId}/reset`)).data.code
  const code = (await api.call(admin, 'POST', `/api/members/${betoId}/reset`)).data.code
  const reset = (c: string) => api.call(null, 'POST', '/api/reset', { code: c, password: 'password4' })
  assert.equal((await reset(first)).status, 403) // Replaced by the newer one.
  assert.deepEqual((await reset(code)).data, { name: 'Beto' })
  assert.equal((await reset(code)).status, 403)
  assert.equal((await api.call(beto, 'GET', '/api/me')).status, 401)
  beto = (await login('Beto', 'password4')).cookie
})

test('two steps: password and code, with backup codes and no replays', async () => {
  assert.equal((await api.call(beto, 'POST', '/api/me/2fa/setup', { password: 'nope' })).status, 403)
  const { secret, uri } = (await api.call(beto, 'POST', '/api/me/2fa/setup', { password: 'password4' })).data
  assert.match(uri, /^otpauth:\/\/totp\/useCord:Beto\?secret=/)
  assert.equal((await login('Beto', 'password4')).status, 200) // Nothing changes until the code is checked.
  assert.equal((await api.call(beto, 'POST', '/api/me/2fa/enable', { code: '000000' })).status, 400)
  const now = codeAt(secret, stepOf())
  const { codes } = (await api.call(beto, 'POST', '/api/me/2fa/enable', { code: now })).data
  assert.equal(codes.length, 8)
  assert.equal((await me(beto)).user.twoStep, 1)
  const asked = await login('Beto', 'password4')
  assert.deepEqual([asked.status, asked.data.needCode, asked.cookie], [401, true, ''])
  assert.equal((await login('Beto', 'password4', now)).status, 401) // Already used.
  assert.equal((await login('Beto', 'password4', codeAt(secret, stepOf() + 1))).status, 200)
  assert.equal((await login('Beto', 'password4', codes[0])).status, 200)
  assert.equal((await login('Beto', 'password4', codes[0])).status, 401)
  // A recovery link changes the password, but does not skip the second step.
  const { code } = (await api.call(admin, 'POST', `/api/members/${betoId}/reset`)).data
  await api.call(null, 'POST', '/api/reset', { code, password: 'password5' })
  assert.equal((await login('Beto', 'password5')).data.needCode, true)
  await api.call(admin, 'DELETE', `/api/members/${betoId}/2fa`) // Lost phone.
  const back = await login('Beto', 'password5')
  assert.equal(back.status, 200)
  beto = back.cookie
})

test('guessing codes is cut off', async () => {
  const { secret } = (await api.call(beto, 'POST', '/api/me/2fa/setup', { password: 'password5' })).data
  await api.call(beto, 'POST', '/api/me/2fa/enable', { code: codeAt(secret, stepOf()) })
  let last = 0
  for (let i = 0; i < 12 && last !== 429; i++) last = (await login('Beto', 'password5', 'nocode')).status
  assert.equal(last, 429)
})

test('what administrators do is written down, only for them, without secrets', async () => {
  await api.call(admin, 'POST', '/api/channels', { name: 'auditado', type: 'text' })
  const entries: LogEntry[] = (await api.call(admin, 'GET', '/api/audit')).data
  const actions = entries.map((e) => e.action)
  for (const action of ['Creó un canal', 'Creó un enlace de recuperación', 'Quitó la verificación en dos pasos', 'Creó una invitación']) {
    assert.ok(actions.includes(action), action)
  }
  assert.equal(entries[0]!.actor, 'Ana')
  assert.ok(!/password|otpauth/.test(JSON.stringify(entries)))
  await api.call(admin, 'DELETE', `/api/members/${betoId}/2fa`)
  assert.equal((await api.call(beto, 'GET', '/api/audit')).status, 403)
})
