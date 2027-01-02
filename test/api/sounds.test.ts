// The soundboard: who adds, deletes and plays sounds, and who hears them.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type { BoardSound, Me } from '../../shared/schema.ts'
import { startApi, until, type Api } from '../support/api.ts'

let api: Api, ana: string, beto: string, caro: string, open: string, hidden: string
const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(200)])
const add = (who: string, name: string, data = mp3, emoji = '🦆') =>
  api.call(who, 'POST', `/api/sounds?${new URLSearchParams({ name, emoji })}`, data, { 'content-type': 'application/octet-stream' })
const list = async (who: string): Promise<BoardSound[]> => (await api.call(who, 'GET', '/api/sounds')).data
const play = async (who: string, room: string, sound: string) => (await api.call(who, 'POST', `/api/voice/${room}/sounds/${sound}`)).status

before(async () => {
  api = await startApi({ soundGapMs: 0 })
  ana = api.admin
  beto = await api.join('Beto')
  caro = await api.join('Caro')
  open = ((await api.call(ana, 'GET', '/api/me')).data as Me).channels.find((c) => c.type === 'voice')!.id
  const team = (await api.call(ana, 'POST', '/api/roles', { name: 'Dirección' })).data.id
  hidden = (await api.call(ana, 'POST', '/api/channels', { name: 'Reservada', type: 'voice', private: true, roles: [team] })).data.id
})
after(() => api.close())

test('anyone adds a sound; only its owner or an administrator deletes it', async () => {
  const watching = await api.socket(caro)
  assert.equal((await add(beto, 'Pato')).status, 201)
  await until(() => watching.events.some((e) => e.t === 'sounds' && e.sounds[0]?.name === 'Pato'))
  const [duck] = await list(caro)
  assert.deepEqual([duck!.name, duck!.emoji], ['Pato', '🦆'])
  const file = await api.call(caro, 'GET', '/api/sounds/' + duck!.id)
  assert.deepEqual([file.status, file.headers.get('content-type')], [200, 'application/octet-stream'])
  assert.equal((await api.call(caro, 'DELETE', '/api/sounds/' + duck!.id)).status, 403)
  assert.equal((await api.call(beto, 'DELETE', '/api/sounds/' + duck!.id)).status, 200)
  await add(beto, 'Otro')
  assert.equal((await api.call(ana, 'DELETE', '/api/sounds/' + (await list(ana))[0]!.id)).status, 200)
  assert.deepEqual(await list(ana), [])
  assert.equal((await api.call(null, 'GET', '/api/sounds')).status, 401)
  watching.close()
})

test('only short audio files, with a name and an emoji', async () => {
  assert.equal((await add(beto, 'Página', Buffer.from('<script>alert(1)</script>'))).status, 400)
  assert.equal((await add(beto, 'Grande', Buffer.concat([mp3, Buffer.alloc(600 * 1024)]))).status, 413)
  assert.equal((await add(beto, '')).status, 400)
  for (const emoji of ['', 'ab', '12', '<b>']) assert.equal((await add(beto, 'Mal', mp3, emoji)).status, 400, emoji)
  for (const emoji of ['🇦🇷', '👩🏽‍💻', '❤️']) assert.equal((await add(beto, 'Bien', mp3, emoji)).status, 201, emoji)
})

test('a sound reaches only who is in that room, and only from inside', async () => {
  const [a, b, c] = [await api.socket(ana), await api.socket(beto), await api.socket(caro)]
  assert.equal(await play(beto, open, 'tada'), 403) // Not inside yet.
  const enter = (ws: typeof a, channelId: string, deaf = false) => ws.send(JSON.stringify({ t: 'voice', channelId, deaf }))
  enter(a, open)
  enter(b, open)
  await until(() => c.events.some((e) => e.t === 'presence' && Object.keys(e.voice).length === 2))
  assert.equal(await play(beto, open, 'tada'), 200)
  for (const ws of [a, b]) await until(() => ws.events.some((e) => e.t === 'sound' && e.id === 'tada' && e.emoji === '🎉' && e.channelId === open))
  assert.ok(!c.events.some((e) => e.t === 'sound'))
  assert.equal(await play(beto, open, 'nada'), 400)
  assert.equal(await play(beto, open, '00000000-0000-4000-8000-000000000000'), 404)
  assert.equal(await play(beto, hidden, 'tada'), 404) // As if it didn't exist.
  enter(b, open, true)
  await until(() => c.events.at(-1)?.deaf?.length === 1)
  assert.equal(await play(beto, open, 'tada'), 403) // Nobody plays what they can't hear.
  for (const ws of [a, b, c]) ws.close()
})

test('one person cannot flood the room', async () => {
  const slow = await startApi({ soundGapMs: 60_000 })
  const room = ((await slow.call(slow.admin, 'GET', '/api/me')).data as Me).channels.find((c) => c.type === 'voice')!.id
  const ws = await slow.socket(slow.admin)
  ws.send(JSON.stringify({ t: 'voice', channelId: room }))
  await until(() => ws.events.some((e) => e.t === 'presence' && Object.keys(e.voice).length))
  const go = async () => (await slow.call(slow.admin, 'POST', `/api/voice/${room}/sounds/bell`)).status
  assert.deepEqual([await go(), await go()], [200, 429])
  await slow.close()
})
