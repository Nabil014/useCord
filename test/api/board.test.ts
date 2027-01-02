// Whiteboards: who can use them, how two people's changes are put together, and their images.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { MAX_BOARD_ELEMENTS, type Me } from '../../shared/schema.ts'
import { startApi, until, type Api } from '../support/api.ts'

let api: Api, admin: string, beto: string, eva: string, betoId: string, evaId: string, team: string, general: string, secret: string
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const shape = (id: string, version = 1, versionNonce = 5, more = {}) =>
  ({ id, type: 'rectangle', version, versionNonce, isDeleted: false, x: 0, y: 0, width: 10, height: 10, index: 'a1', ...more })
const save = (who: string, channel: string, ...elements: object[]) => api.call(who, 'POST', `/api/channels/${channel}/board`, { elements })
const load = async (who: string, channel: string) => (await api.call(who, 'GET', `/api/channels/${channel}/board`)).data
const me = async (who: string): Promise<Me> => (await api.call(who, 'GET', '/api/me')).data
const make = async (name: string, more = {}) => (await api.call(admin, 'POST', '/api/channels', { name, type: 'text', ...more })).data.id as string

before(async () => {
  api = await startApi()
  admin = api.admin
  beto = await api.join('Beto')
  eva = await api.join('Eva')
  betoId = (await me(beto)).user.id
  evaId = (await me(eva)).user.id
  general = (await me(admin)).channels[0]!.id
  team = (await api.call(admin, 'POST', '/api/roles', { name: 'Diseño' })).data.id
  await api.call(admin, 'PUT', `/api/members/${betoId}/roles`, { roles: [team] })
  secret = await make('secreto', { private: true, roles: [team] })
})
after(() => api.close())

test('the newest version of each element stays', async () => {
  assert.deepEqual(await load(beto, general), { elements: [], images: [] })
  assert.deepEqual((await save(beto, general, shape('a', 2), shape('b'))).data, { newer: [] })
  const older = await save(admin, general, shape('a', 1), shape('c'))
  assert.deepEqual(older.data.newer.map((e: any) => [e.id, e.version]), [['a', 2]]) // Told what it missed.
  assert.equal((await save(admin, general, shape('a', 2, 9))).data.newer[0].versionNonce, 5) // A tie: the lowest number.
  assert.deepEqual((await save(admin, general, shape('a', 2, 3))).data.newer, [])
  assert.deepEqual((await save(admin, general, shape('a', 2, 3))).data.newer, []) // Sent twice.
  await save(admin, general, shape('b', 2, 1, { isDeleted: true }))
  const { elements } = await load(beto, general)
  assert.deepEqual(elements.map((e: any) => [e.id, e.versionNonce, e.isDeleted, e.index]).sort(),
    [['a', 3, false, 'a1'], ['b', 1, true, 'a1'], ['c', 5, false, 'a1']])
})

test('bad elements are refused, and nothing of that request is kept', async () => {
  const channel = await make('malos')
  for (const bad of [{ type: 'embeddable' }, { type: 'iframe' }, { id: '../x' }, { version: -1 }, { x: null }, { fileId: '../../x' }]) {
    assert.equal((await save(beto, channel, shape('ok'), shape('bad', 1, 1, bad))).status, 400, JSON.stringify(bad))
  }
  assert.equal((await save(beto, channel)).status, 400)
  assert.deepEqual((await load(beto, channel)).elements, [])
})

test('a full board takes nothing else, but can be emptied', async () => {
  const channel = await make('llena')
  const all = Array.from({ length: MAX_BOARD_ELEMENTS }, (_, i) => shape('e' + i))
  for (let i = 0; i < all.length; i += 500) assert.equal((await save(beto, channel, ...all.slice(i, i + 500))).status, 200)
  assert.equal((await save(beto, channel, shape('otro'))).status, 413)
  assert.equal((await load(beto, channel)).elements.length, MAX_BOARD_ELEMENTS)
  assert.equal((await save(beto, channel, shape('e0', 2, 1, { x: 5 }))).status, 200)
  assert.equal((await save(beto, channel, shape('e0', 3, 1, { isDeleted: true }))).status, 200)
  assert.equal((await save(beto, channel, shape('otro'))).status, 200)
})

test('images: only real ones, and only on their board', async () => {
  const path = (channel: string, id = 'f1') => `/api/channels/${channel}/board/images/${id}`
  assert.equal((await api.call(beto, 'PUT', path(secret), Buffer.from('<svg onload="alert(1)">'))).status, 400)
  assert.equal((await api.call(beto, 'PUT', path(secret), PNG)).status, 201)
  assert.equal((await api.call(beto, 'PUT', path(secret), PNG)).status, 200) // Already there.
  assert.deepEqual((await load(beto, secret)).images, ['f1'])
  const got = await api.call(admin, 'GET', path(secret))
  assert.deepEqual([got.status, got.headers.get('content-type')], [200, 'image/png'])
  assert.equal((await api.call(beto, 'GET', path(general))).status, 404)
  assert.equal((await api.call(beto, 'GET', path(secret, 'nada'))).status, 404)
})

test('a board is closed to whoever does not see its channel', async () => {
  const direct = (await api.call(beto, 'POST', '/api/direct/' + evaId)).data.id
  await save(beto, secret, shape('oculto'))
  for (const [who, channel] of [[eva, secret], [admin, direct]] as const) { // Not even administrators read private messages.
    const path = `/api/channels/${channel}/board`
    assert.equal((await api.call(who, 'GET', path)).status, 404)
    assert.equal((await save(who, channel, shape('colado'))).status, 404)
    assert.equal((await api.call(who, 'GET', path + '/images/f1')).status, 404)
    assert.equal((await api.call(who, 'PUT', path + '/images/f2', PNG)).status, 404)
  }
  assert.equal((await save(eva, direct, shape('entre dos'.replace(' ', '-')))).status, 200)
})

test('live changes and pointers reach only those with the board open', async () => {
  const [ana, mine, out, elsewhere] = await Promise.all([admin, beto, eva, admin].map((c) => api.socket(c))) as [any, any, any, any]
  const say = (ws: any, event: object) => ws.send(JSON.stringify(event))
  const seen = (ws: any, t: string) => ws.events.filter((e: any) => e.t === t)
  for (const ws of [ana, mine, out]) say(ws, { t: 'board', channelId: secret })
  say(elsewhere, { t: 'board', channelId: general })
  await until(() => seen(ana, 'board-open').length && seen(mine, 'board-open').length && seen(elsewhere, 'board-open').length)
  await save(beto, secret, shape('vivo'))
  for (const ws of [out, mine]) say(ws, { t: 'pointer', x: 1, y: 2, laser: false, down: true })
  await until(() => seen(ana, 'board').length && seen(ana, 'pointer').length)
  assert.equal(seen(ana, 'board')[0].elements[0].id, 'vivo')
  assert.deepEqual(seen(ana, 'pointer').map((e: any) => [e.userId, e.x, e.y, e.down]), [[betoId, 1, 2, true]])
  assert.equal(seen(mine, 'pointer').length, 0) // Not your own.
  // Out of the team, out of the board.
  await api.call(admin, 'PUT', `/api/members/${betoId}/roles`, { roles: [] })
  await until(() => seen(ana, 'pointer-gone').length)
  await save(admin, secret, shape('despues'))
  say(mine, { t: 'pointer', x: 3, y: 3, laser: false, down: false })
  await until(() => seen(ana, 'board').length === 2)
  await api.call(admin, 'PUT', `/api/members/${betoId}/roles`, { roles: [team] })
  await until(() => mine.events.at(-1))
  assert.equal(seen(mine, 'board').length, 1)
  assert.equal(seen(ana, 'pointer').length, 1)
  for (const ws of [out, elsewhere]) assert.ok(!seen(ws, 'board').length && !seen(ws, 'pointer').length && !seen(ws, 'pointer-gone').length)
  assert.equal(seen(out, 'board-open').length, 0)
  for (const ws of [ana, mine, out, elsewhere]) ws.close()
})

test('what was deleted goes for good after a day, with its images', async (t) => {
  const channel = await make('limpieza')
  for (const id of ['queda', 'sobra']) {
    await api.call(beto, 'PUT', `/api/channels/${channel}/board/images/${id}`, PNG)
    await save(beto, channel, shape(id, 1, 1, { type: 'image', fileId: id }))
  }
  await save(beto, channel, shape('sobra', 2, 1, { type: 'image', fileId: 'sobra', isDeleted: true }))
  assert.equal((await load(beto, channel)).images.length, 2) // It could still be undone.
  const now = Date.now()
  t.mock.method(Date, 'now', () => now + 2 * 86_400_000)
  const board = await load(beto, channel)
  assert.deepEqual([board.images, board.elements.map((e: any) => e.id)], [['queda'], ['queda']])
  assert.equal((await api.call(beto, 'GET', `/api/channels/${channel}/board/images/sobra`)).status, 404)
})

test('deleting the channel takes its board and its images', async () => {
  const channel = await make('efímero')
  await save(beto, channel, shape('foto', 1, 1, { type: 'image', fileId: 'f9' }))
  assert.equal((await api.call(beto, 'PUT', `/api/channels/${channel}/board/images/f9`, PNG)).status, 201)
  assert.equal((await api.call(admin, 'DELETE', '/api/channels/' + channel)).status, 200)
  assert.equal((await api.call(beto, 'GET', `/api/channels/${channel}/board`)).status, 404)
})
