// Channels where only some write, announcements that are confirmed, and calling everyone.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type { Channel, Me, Message } from '../../shared/schema.ts'
import { startApi, until, type Api } from '../support/api.ts'

let api: Api, ana: string, beto: string, caro: string, news: string, betoId: string
const me = async (cookie: string): Promise<Me> => (await api.call(cookie, 'GET', '/api/me')).data
const make = async (body: object): Promise<Channel> => (await api.call(ana, 'POST', '/api/channels', { type: 'text', ...body })).data
const say = (cookie: string, channel: string, text = 'hola') => api.call(cookie, 'POST', `/api/channels/${channel}/messages`, { text })

before(async () => {
  api = await startApi({ sweepMs: 20, temporaryGraceMs: 150 })
  ana = api.admin
  beto = await api.join('Beto')
  caro = await api.join('Caro')
  betoId = (await me(beto)).user.id
  news = (await make({ name: 'Anuncios', purpose: 'Lo que todos deben saber', mode: 'announce' })).id
})
after(() => api.close())

test('only who manages a limited channel writes in it', async () => {
  const general = (await me(beto)).channels.find((c) => c.name === 'general')!
  assert.deepEqual([general.mode, general.purpose], ['open', ''])
  assert.equal((await say(beto, news)).status, 403)
  const mine = (await say(beto, general.id)).data as Message
  assert.equal((await api.call(beto, 'POST', `/api/messages/${mine.id}/forward`, { to: news })).status, 403)
  await api.call(ana, 'PATCH', '/api/channels/' + general.id, { mode: 'readonly' })
  assert.equal((await say(beto, general.id)).status, 403)
  assert.equal((await say(ana, general.id)).status, 201)
  await api.call(ana, 'PATCH', '/api/channels/' + general.id, { mode: 'open' })
  const room = (await me(ana)).channels.find((c) => c.type === 'voice')!.id
  assert.equal((await api.call(ana, 'PATCH', '/api/channels/' + room, { mode: 'announce' })).status, 400)
  assert.equal((await api.call(ana, 'POST', '/api/channels', { name: 'x', type: 'voice', mode: 'readonly' })).status, 400)
})

test('an announcement waits for each person until they confirm it', async () => {
  const watching = await api.socket(ana)
  const m = (await say(ana, news, 'El lunes no hay oficina')).data as Message
  assert.deepEqual((await me(beto)).announcements.map((x) => x.id), [m.id])
  assert.deepEqual((await me(ana)).announcements, [])
  await api.call(beto, 'POST', `/api/channels/${news}/read`, { id: m.id })
  await until(() => watching.events.some((e) => e.t === 'seen' && e.userId === betoId && e.id === m.id))
  const readers = (await api.call(ana, 'GET', `/api/channels/${news}/readers`)).data
  assert.equal(readers[betoId], m.id)
  assert.equal(Object.keys(readers).length, 3)
  assert.deepEqual((await api.call(beto, 'PUT', `/api/messages/${m.id}/ack`)).data.acks, [betoId])
  assert.deepEqual((await api.call(beto, 'PUT', `/api/messages/${m.id}/ack`)).data.acks, [betoId]) // Twice is once.
  assert.equal((await api.call(ana, 'PUT', `/api/messages/${m.id}/ack`)).status, 400)
  assert.deepEqual((await me(beto)).announcements, [])
  assert.equal((await me(caro)).announcements.length, 1)
  const late = await api.join('Dani') // What was said before they came isn't for them.
  assert.deepEqual((await me(late)).announcements, [])
  watching.close()
})

test('calling everyone rings for those who see the channel, in a room that goes when it empties', async () => {
  const team = (await api.call(ana, 'POST', '/api/roles', { name: 'Diseño' })).data.id
  await api.call(ana, 'PUT', `/api/members/${betoId}/roles`, { roles: [team] })
  const design = await make({ name: 'diseño', private: true, roles: [team] })
  const [one, two] = [await api.socket(beto), await api.socket(caro)]
  assert.equal((await api.call(beto, 'POST', `/api/channels/${design.id}/call`, { reason: 'x' })).status, 403)
  assert.equal((await api.call(ana, 'POST', `/api/channels/${design.id}/call`, { reason: ' ' })).status, 400)
  const call = await api.call(ana, 'POST', `/api/channels/${design.id}/call`, { reason: 'Se cayó la web', urgent: true })
  assert.equal(call.status, 201)
  assert.equal((await api.call(ana, 'POST', `/api/channels/${design.id}/call`, { reason: 'otra' })).status, 409)
  await until(() => one.events.some((e) => e.t === 'call-all' && e.urgent && e.message.callId === call.data.room.id && e.message.text === 'Se cayó la web'))
  assert.ok((await me(beto)).channels.some((c) => c.id === call.data.room.id))
  assert.ok(!(await me(caro)).channels.some((c) => c.id === call.data.room.id))
  assert.ok(!two.events.some((e) => e.t === 'call-all'))
  await until(() => one.events.at(-1)?.t === 'channels' && !one.events.at(-1).channels.some((c: Channel) => c.id === call.data.room.id))
  assert.equal((await api.call(ana, 'POST', `/api/channels/${design.id}/call`, { reason: 'otra' })).status, 201)
  one.close(); two.close()
})
