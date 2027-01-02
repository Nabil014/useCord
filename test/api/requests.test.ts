// What people ask each other for and what each one has to do: who sees it, whose turn it is, and the reminders.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type { HelpRequest, Me, Task } from '../../shared/schema.ts'
import { startApi, until, type Api } from '../support/api.ts'

let api: Api, ana: string, beto: string, caro: string, betoId: string, anaId: string
const me = async (cookie: string): Promise<Me> => (await api.call(cookie, 'GET', '/api/me')).data
const ask = async (kind: string, text = 'Ayuda', link?: string): Promise<HelpRequest> => {
  const res = await api.call(ana, 'POST', '/api/requests', { kind, to: betoId, text, link })
  assert.equal(res.status, 201)
  return res.data
}
const act = (cookie: string, r: HelpRequest, action: string, text?: string) => api.call(cookie, 'POST', '/api/requests/' + r.id, { action, text })

before(async () => {
  api = await startApi({ sweepMs: 20 })
  ana = api.admin
  beto = await api.join('Beto')
  caro = await api.join('Caro')
  anaId = (await me(ana)).user.id
  betoId = (await me(beto)).user.id
})
after(() => api.close())

test('a review goes from one to the other until it is approved and closed', async () => {
  const watching = await api.socket(ana)
  const r = await ask('review', 'El menú nuevo', 'https://github.com/x/y/pull/3')
  assert.deepEqual([r.from, r.to, r.status, r.link], [anaId, betoId, 'waiting', 'https://github.com/x/y/pull/3'])
  assert.deepEqual((await me(beto)).requests.map((x) => x.id), [r.id])
  assert.equal((await act(ana, r, 'approve')).status, 403) // Not your own.
  assert.equal((await act(beto, r, 'start')).data.status, 'reviewing')
  assert.equal((await act(beto, r, 'changes')).status, 400) // Without saying which.
  assert.equal((await act(beto, r, 'changes', 'Falta una prueba')).data.status, 'changes')
  assert.equal((await act(beto, r, 'later')).status, 409) // It isn't his turn.
  assert.equal((await act(ana, r, 'reply', 'Ya lo corregí')).data.status, 'waiting')
  assert.equal((await act(beto, r, 'approve')).data.status, 'approved')
  const done = (await act(ana, r, 'resolve')).data as HelpRequest
  assert.equal(done.status, 'done')
  assert.deepEqual(done.replies.map((x) => [x.userId, x.text]), [[betoId, 'Falta una prueba'], [anaId, 'Ya lo corregí']])
  assert.equal((await act(beto, r, 'reply', 'tarde')).status, 409)
  await until(() => watching.events.filter((e) => e.t === 'request').length >= 6)
  watching.close()
})

test('only a review can be approved, and nobody asks themselves', async () => {
  const r = await ask('question')
  assert.equal((await act(beto, r, 'approve')).status, 400)
  assert.equal((await act(beto, r, 'reply', 'Así')).data.status, 'answered')
  assert.equal((await api.call(ana, 'POST', '/api/requests', { kind: 'question', to: anaId, text: 'yo' })).status, 400)
  assert.equal((await api.call(ana, 'POST', '/api/requests', { kind: 'review', to: betoId, text: 'x', link: 'javascript:alert(1)' })).status, 400)
  assert.equal((await api.call(ana, 'POST', '/api/requests', { kind: 'review', to: crypto.randomUUID(), text: 'x' })).status, 404)
})

test('what was put off comes back to both', async (t) => {
  const r = await ask('blocker')
  const [one, two] = [await api.socket(ana), await api.socket(beto)]
  const later = (await act(beto, r, 'later')).data.later
  assert.ok(later > Date.now())
  t.mock.method(Date, 'now', () => later + 1)
  await until(() => [one, two].every((s) => s.events.some((e) => e.t === 'request' && e.due && e.request.id === r.id && e.request.later === null)))
  one.close(); two.close()
})

test('tasks are for their owner, and for whoever wrote them down', async () => {
  const own = (await api.call(ana, 'POST', '/api/tasks', { text: 'Preparar la demo', due: '2027-01-31' })).data as Task
  assert.deepEqual([own.userId, own.by, own.due], [anaId, null, '2027-01-31'])
  const given = (await api.call(ana, 'POST', '/api/tasks', { text: 'Subir el vídeo', to: betoId })).data as Task
  assert.deepEqual([given.userId, given.by, given.byName], [betoId, anaId, 'Ana'])
  assert.deepEqual((await me(ana)).tasks.map((x) => x.id), [own.id])
  assert.deepEqual((await me(beto)).tasks.map((x) => x.id), [given.id])
  assert.ok((await api.call(beto, 'PATCH', '/api/tasks/' + given.id, { done: true })).data.done)
  assert.equal((await api.call(ana, 'PATCH', '/api/tasks/' + given.id, { done: false, text: 'Otro' })).data.text, 'Otro')
  assert.equal((await api.call(ana, 'POST', '/api/tasks', { text: 'x', due: '2027-02-31' })).status, 400)
  assert.equal((await api.call(ana, 'DELETE', '/api/tasks/' + own.id)).status, 200)
  assert.deepEqual((await me(ana)).tasks, [])
})

test('nobody else gets in, not even an administrator', async () => {
  const between = (await api.call(beto, 'POST', '/api/requests', { kind: 'question', to: (await me(caro)).user.id, text: 'secreto' })).data as HelpRequest
  const task = (await api.call(beto, 'POST', '/api/tasks', { text: 'mío' })).data as Task
  for (const [method, path, body] of [
    ['POST', '/api/requests/' + between.id, { action: 'resolve' }],
    ['PATCH', '/api/tasks/' + task.id, { done: true }],
    ['DELETE', '/api/tasks/' + task.id],
  ] as const) assert.equal((await api.call(ana, method, path, body)).status, 404, `${method} ${path}`)
  assert.ok(!JSON.stringify(await me(ana)).includes('secreto'))
})
