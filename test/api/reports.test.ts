// The report of the day, how the team is going, and concentrating without being interrupted.
import assert from 'node:assert/strict'
import { createECDH, randomBytes } from 'node:crypto'
import { after, before, test } from 'node:test'
import type { Me, TeamDay } from '../../shared/schema.ts'
import { startApi, until, type Api } from '../support/api.ts'

let api: Api, ana: string, beto: string, anaId: string, betoId: string
const sent: string[] = []
const today = new Date().toISOString().slice(0, 10)
const me = async (cookie: string): Promise<Me> => (await api.call(cookie, 'GET', '/api/me')).data
const team = async (cookie: string, day = today): Promise<TeamDay> => (await api.call(cookie, 'GET', '/api/team/' + day)).data
const focused = async () => (await me(ana)).members.find((m) => m.id === betoId)!.focus

before(async () => {
  api = await startApi({ sweepMs: 20, sendPush: async (_, payload) => { sent.push(JSON.parse(payload).title) } })
  ana = api.admin
  beto = await api.join('Beto')
  anaId = (await me(ana)).user.id
  betoId = (await me(beto)).user.id
})
after(() => api.close())

test('a report is sent once a day, can be corrected, and everyone sees it', async () => {
  const watching = await api.socket(ana)
  const put = (body: object, day = today) => api.call(beto, 'PUT', '/api/reports/' + day, body)
  assert.equal((await put({ did: [] })).status, 400)
  assert.equal((await put({ did: ['x'] }, '2020-01-01')).status, 400)
  assert.equal((await put({ did: ['x'] }, 'ayer')).status, 400)
  assert.equal((await put({ did: ['Cerrar el menú'], next: 'El chat' })).status, 200)
  assert.equal((await put({ did: ['Cerrar el menú', 'Revisar el PR'], blocked: 'Falta la clave' })).status, 200)
  const { reports } = await team(ana)
  assert.deepEqual(reports.map((r) => [r.userId, r.did, r.next, r.blocked]), [[betoId, ['Cerrar el menú', 'Revisar el PR'], '', 'Falta la clave']])
  assert.deepEqual((await team(ana, '2020-01-01')).reports, [])
  await until(() => watching.events.some((e) => e.t === 'team-changed'))
  watching.close()
})

test('the team sees who waits, not what about; and only what is due', async () => {
  await api.call(ana, 'POST', '/api/requests', { kind: 'question', to: betoId, text: 'algo delicado' })
  for (const [text, due] of [['vence hoy', today], ['sin fecha', null], ['más tarde', '2999-01-01']]) await api.call(beto, 'POST', '/api/tasks', { text, due })
  const seen = await team(ana)
  assert.deepEqual(seen.waiting.map((w) => [w.from, w.to, w.kind]), [[anaId, betoId, 'question']])
  assert.ok(!JSON.stringify(seen).includes('delicado'))
  assert.deepEqual(seen.due.map((t) => [t.userId, t.text]), [[betoId, 'vence hoy']])
  assert.equal((await api.call(null, 'GET', '/api/team/' + today)).status, 401)
})

test('while concentrating only a blocker gets through, and it ends by itself', async (t) => {
  await api.call(beto, 'PUT', '/api/push', { endpoint: 'https://fcm.googleapis.com/fcm/send/beto', preview: true,
    keys: { p256dh: createECDH('prime256v1').generateKeys('base64url'), auth: randomBytes(16).toString('base64url') } })
  const ask = (kind: string) => api.call(ana, 'POST', '/api/requests', { kind, to: betoId, text: 'x' })
  sent.length = 0
  await api.call(beto, 'PUT', '/api/me/focus', { on: true })
  assert.ok(await focused())
  await ask('question')
  const general = (await me(ana)).channels.find((c) => c.type === 'text')!.id
  await api.call(ana, 'POST', `/api/channels/${general}/messages`, { text: 'hola @Beto' })
  await ask('blocker')
  await until(() => sent.length)
  assert.deepEqual(sent, ['Ana está bloqueado'])
  await api.call(beto, 'PUT', '/api/me/focus', { on: false })
  assert.equal(await focused(), null)
  await ask('question')
  await until(() => sent.length === 2)

  const socket = await api.socket(beto)
  await api.call(beto, 'PUT', '/api/me/focus', { on: true })
  const end = (await focused())!
  t.mock.method(Date, 'now', () => end + 1)
  await until(() => socket.events.some((e) => e.t === 'focus-over'))
  assert.equal(await focused(), null)
  socket.close()
})
