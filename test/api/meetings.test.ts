// Meetings: when one starts and ends, what is used in it, what is left, and who can read and correct it.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, beforeEach, test } from 'node:test'
import type { LoggedDecision, Me, Meeting, MeetingBrief, RoomWork } from '../../shared/schema.ts'
import { TINYASR_FILES } from '../../shared/transcription.ts'
import { startApi, until, type Api } from '../support/api.ts'

let api: Api, engine: string, ana: string, beto: string, caro: string, betoId: string, caroId: string, room: string
const me = async (cookie: string): Promise<Me> => (await api.call(cookie, 'GET', '/api/me')).data
const work = async (cookie = ana): Promise<RoomWork> => (await api.call(cookie, 'GET', `/api/voice/${room}/meeting`)).data
const briefs = async (cookie: string): Promise<MeetingBrief[]> => (await api.call(cookie, 'GET', '/api/meetings')).data
const read = async (cookie: string, id: string): Promise<Meeting> => (await api.call(cookie, 'GET', '/api/meetings/' + id)).data
const ok = async (cookie: string, method: string, path: string, body?: unknown) => {
  const res = await api.call(cookie, method, '/api' + path, body)
  assert.ok(res.status < 300, `${method} ${path}: ${res.status} ${JSON.stringify(res.data)}`)
  return res.data
}
async function enter(cookie: string, channelId = room) {
  const ws = await api.socket(cookie), id = (await me(cookie)).user.id
  ws.send(JSON.stringify({ t: 'voice', channelId }))
  await until(() => ws.events.some((e) => e.t === 'presence' && e.voice[id] === channelId))
  return ws
}
const over = (ws: { events: any[] }) => ws.events.filter((e) => e.t === 'meeting-over').at(-1)

before(async () => {
  engine = await mkdtemp(join(tmpdir(), 'usecord-engine-'))
  for (const file of Object.keys(TINYASR_FILES)) {
    await mkdir(dirname(join(engine, file)), { recursive: true })
    await writeFile(join(engine, file), 'x')
  }
  api = await startApi({ transcriptionDir: engine, transcriptGraceMs: 60, meetingGraceMs: 60, sweepMs: 50, temporaryGraceMs: 300 })
  ana = api.admin
  beto = await api.join('Beto')
  caro = await api.join('Caro')
  betoId = (await me(beto)).user.id
  caroId = (await me(caro)).user.id
})
after(async () => { await api.close(); await rm(engine, { recursive: true }) })
beforeEach(async () => { room = (await ok(ana, 'POST', '/channels', { name: 'Reuniones', type: 'voice' })).id })

test('two people in a room are a meeting; talking alone, or writing nothing, leaves nothing', async () => {
  const a = await enter(ana)
  assert.equal((await work()).live, null)
  const b = await enter(beto)
  await until(() => a.events.some((e) => e.t === 'meeting' && e.live))
  assert.ok((await work(caro)).live)
  a.close(); b.close()
  await until(async () => !(await work()).live)
  await new Promise((r) => setTimeout(r, 150))
  assert.equal((await work()).live, null)
  assert.deepEqual((await work()).past, [])
})

test('a template gives it topics, and what was written is left for who was there and who was not', async () => {
  const a = await enter(ana), b = await enter(beto)
  assert.equal((await api.call(caro, 'POST', `/api/voice/${room}/meeting`, { template: 'daily' })).status, 409) // From outside.
  await ok(ana, 'POST', `/voice/${room}/meeting`, { template: 'daily' })
  await ok(beto, 'PATCH', `/voice/${room}/meeting`, { topic: 2 })
  assert.equal((await api.call(beto, 'PATCH', `/api/voice/${room}/meeting`, { topic: 3 })).status, 409)
  const { live } = await work()
  assert.deepEqual([live!.template, live!.topic], ['daily', 2])
  await ok(beto, 'PUT', `/voice/${room}/notes`, { base: '', text: '# Hoy\n- Revisar' })
  await ok(ana, 'POST', `/meetings/${live!.id}/decisions`, { text: 'Salimos el lunes', why: 'Está listo', discarded: 'El viernes' })
  await ok(ana, 'POST', `/meetings/${live!.id}/tasks`, { text: 'Avisar al cliente', to: betoId })
  await ok(ana, 'POST', `/meetings/${live!.id}/tasks`, { text: 'Actualizar la web' })
  assert.equal((await api.call(ana, 'GET', '/api/meetings/' + live!.id)).status, 409) // Not over yet.
  a.close()
  b.send(JSON.stringify({ t: 'voice', channelId: null })) // The last one leaves: it ends by itself.
  await until(() => over(b)?.kept)

  const [missed] = await briefs(caro), [mine] = await briefs(beto)
  assert.deepEqual([missed!.id, missed!.title, missed!.attended, missed!.seen, missed!.mine, missed!.tasks], [live!.id, 'Diaria', false, false, 0, 2])
  assert.deepEqual([mine!.attended, mine!.mine], [true, 1])
  await ok(caro, 'PUT', `/meetings/${live!.id}/seen`)
  assert.equal((await briefs(caro))[0]!.seen, true)
  const whole = await read(caro, live!.id)
  assert.equal(whole.notes, '# Hoy\n- Revisar')
  assert.equal(whole.people.length, 2)
  assert.equal(whole.editable, false)
  assert.deepEqual(whole.decisions.map((d) => [d.text, d.why, d.discarded]), [['Salimos el lunes', 'Está listo', 'El viernes']])
  assert.equal((await work()).notes.text, '# Hoy\n- Revisar') // They stay in the room.
  assert.deepEqual((await work()).pending.map((t) => t.text), ['Avisar al cliente', 'Actualizar la web'])
  const log: LoggedDecision[] = (await api.call(caro, 'GET', '/api/decisions')).data
  assert.deepEqual([log[0]!.text, log[0]!.place, log[0]!.people.length], ['Salimos el lunes', 'Reuniones', 2])

  // Only who was there or runs the room corrects it.
  for (const [method, path, body] of [['POST', 'decisions', { text: 'x' }], ['POST', 'tasks', { text: 'x' }], ['POST', 'send'], ['DELETE', `tasks/${whole.tasks[0]!.id}`], ['DELETE', `decisions/${whole.decisions[0]!.id}`], ['DELETE', '']] as const)
    assert.equal((await api.call(caro, method, `/api/meetings/${live!.id}/${path}`, body)).status, 403, path)
  await ok(beto, 'PUT', `/meetings/${live!.id}/tasks/${whole.tasks[1]!.id}`, { to: caroId })
  assert.deepEqual((await me(caro)).tasks.map((t) => [t.text, t.byName]), [['Actualizar la web', 'Beto']])
  await ok(beto, 'PUT', `/meetings/${live!.id}/tasks/${whole.tasks[1]!.id}`, { to: betoId })
  assert.deepEqual((await me(caro)).tasks, [])
  await ok(beto, 'DELETE', `/meetings/${live!.id}/tasks/${whole.tasks[0]!.id}`) // It was wrong: it leaves their list too.
  assert.deepEqual((await me(beto)).tasks.map((t) => t.text), ['Actualizar la web'])
  await ok(beto, 'PATCH', '/tasks/' + (await me(beto)).tasks[0]!.id, { done: true })
  assert.deepEqual((await work()).pending, [])

  const back = await api.socket(ana)
  await ok(beto, 'POST', `/meetings/${live!.id}/send`)
  await until(() => back.events.some((e) => e.t === 'meeting-sent' && e.by === 'Beto'))
  assert.equal((await api.call(beto, 'POST', `/api/meetings/${live!.id}/send`)).status, 409) // Once.
  await ok(ana, 'DELETE', `/meetings/${live!.id}`)
  assert.equal((await api.call(beto, 'GET', `/api/meetings/${live!.id}`)).status, 404)
  back.close(); b.close()
})

test('notes written at the same time are both kept', async () => {
  const path = `/voice/${room}/notes`
  const first = await ok(ana, 'PUT', path, { base: '', text: 'uno\ndos' })
  await ok(beto, 'PUT', path, { base: first.text, text: 'uno\ndos\ntres' })
  assert.deepEqual(await ok(ana, 'PUT', path, { base: first.text, text: 'cero\nuno\ndos' }), { text: 'cero\nuno\ndos\ntres', version: 3 })
  assert.equal((await api.call(ana, 'PUT', '/api' + path, { base: '', text: 'x'.repeat(20_001) })).status, 400)
})

test('cards move between columns', async () => {
  const watching = await api.socket(caro)
  await ok(ana, 'POST', `/voice/${room}/cards`, { text: 'Diseño' })
  await ok(beto, 'POST', `/voice/${room}/cards`, { text: 'Textos', column: 'doing' })
  const [first] = (await work()).cards
  await ok(beto, 'PATCH', '/cards/' + first!.id, { column: 'doing' })
  await ok(beto, 'PATCH', '/cards/' + first!.id, { text: 'Diseño final' })
  assert.deepEqual((await work()).cards.map((c) => [c.text, c.column]), [['Textos', 'doing'], ['Diseño final', 'doing']])
  await until(() => watching.events.some((e) => e.t === 'cards' && e.cards.at(-1)?.text === 'Diseño final'))
  await ok(caro, 'DELETE', '/cards/' + first!.id)
  assert.equal((await work()).cards.length, 1)
  assert.equal((await api.call(ana, 'PATCH', '/api/cards/' + first!.id, { column: 'done' })).status, 404)
  watching.close()
})

test('the most voted option is written down as a decision; a tie is not', async () => {
  const a = await enter(ana), b = await enter(beto), path = `/voice/${room}/poll`
  assert.equal((await api.call(ana, 'POST', '/api' + path, { question: '¿Cuándo?', options: ['Lunes'] })).status, 400)
  assert.equal((await api.call(ana, 'POST', '/api' + path, { question: '¿Cuándo?', options: ['Lunes', 'lunes'] })).status, 400)
  await ok(ana, 'POST', path, { question: '¿Cuándo salimos?', options: ['Lunes', 'Martes'] })
  assert.equal((await api.call(beto, 'POST', '/api' + path, { question: 'Otra', options: ['a', 'b'] })).status, 409)
  assert.equal((await api.call(caro, 'PUT', `/api${path}/vote`, { option: 0 })).status, 409)
  await ok(ana, 'PUT', path + '/vote', { option: 0 })
  await ok(beto, 'PUT', path + '/vote', { option: 0 })
  await ok(beto, 'PUT', path + '/vote', { option: 1 }) // Changed their mind.
  assert.equal((await api.call(beto, 'DELETE', '/api' + path)).status, 403) // Not theirs.
  await ok(ana, 'DELETE', path)
  const log = async (): Promise<LoggedDecision[]> => (await api.call(ana, 'GET', '/api/decisions')).data
  const before = (await log()).length
  await ok(beto, 'POST', path, { question: '¿Quién presenta?', options: ['Ana', 'Beto', 'Caro'] })
  await ok(ana, 'PUT', path + '/vote', { option: 1 })
  await ok(ana, 'DELETE', path) // Who runs the room can.
  a.close(); b.close()
  await until(() => over(b)?.kept || a.events)
  await new Promise((r) => setTimeout(r, 200))
  const all = await log()
  assert.equal(all.length, before + 1)
  assert.deepEqual([all[0]!.text, all[0]!.why, all[0]!.discarded], ['¿Quién presenta? Beto', 'Votación: 1 de 1 voto', 'Ana, Caro'])
})

test('a decision is written down from inside the room, and an empty one starts nothing', async () => {
  const path = `/voice/${room}/decisions`
  assert.equal((await api.call(ana, 'POST', '/api' + path, { text: 'Desde fuera' })).status, 409)
  const a = await enter(ana)
  assert.equal((await api.call(ana, 'POST', '/api' + path, { text: ' ' })).status, 400)
  assert.equal((await work()).live, null)
  await ok(ana, 'POST', path, { text: 'Salimos el lunes', why: 'Está listo', discarded: 'El viernes' })
  a.close()
  await until(async () => (await work()).past.length === 1)
  assert.deepEqual((await read(ana, (await work()).past[0]!.id)).decisions.map((d) => [d.text, d.why, d.discarded]), [['Salimos el lunes', 'Está listo', 'El viernes']])
})

test('ending it for everyone: only who runs the room, and the whiteboard stays in the room with a copy apart', async () => {
  const drawing = (id: string) => ({ id, type: 'rectangle', version: 1, versionNonce: 1, isDeleted: false, x: 0, y: 0, width: 50, height: 50 })
  const a = await enter(ana), b = await enter(beto)
  await until(async () => (await work()).live)
  b.send(JSON.stringify({ t: 'board', channelId: room }))
  await ok(beto, 'POST', `/channels/${room}/board`, { elements: [drawing('uno')] })
  await ok(ana, 'PUT', `/voice/${room}/timer`, { minutes: 5 })
  const { live } = await work()
  assert.ok(live!.timer!.left > 290_000 && live!.timer!.total === 300_000)
  await ok(beto, 'DELETE', `/voice/${room}/timer`)
  assert.equal((await work()).live!.timer, null)
  assert.equal((await api.call(ana, 'PUT', `/api/voice/${room}/timer`, { minutes: 7 })).status, 400)
  assert.equal((await api.call(beto, 'DELETE', `/api/voice/${room}/meeting`)).status, 403)
  await ok(ana, 'DELETE', `/voice/${room}/meeting`)
  await until(() => over(b)?.by && over(a)?.kept)
  assert.equal((await work()).live, null) // Still in the room, they don't start another.
  assert.equal((await read(beto, live!.id)).board!.length, 1)
  assert.ok((await api.call(ana, 'GET', `/api/channels/${room}/board`)).data.elements.every((e: { isDeleted: boolean }) => !e.isDeleted))
  a.close(); b.close()
})

test('a retrospective prepares the whiteboard, without touching what is on it', async () => {
  const a = await enter(ana), elements = async () => (await api.call(ana, 'GET', `/api/channels/${room}/board`)).data.elements as { type: string }[]
  await ok(ana, 'POST', `/voice/${room}/meeting`, { template: 'retro' })
  assert.deepEqual((await elements()).map((e) => e.type), ['rectangle', 'text', 'rectangle', 'text', 'rectangle', 'text']) // Each title over its note.
  await ok(ana, 'POST', `/voice/${room}/meeting`, { template: 'retro' })
  assert.equal((await elements()).length, 6)
  a.close()
})

test('the summary of its transcript fills the decisions and the tasks', async () => {
  const a = await enter(ana), b = await enter(beto)
  const { id } = await ok(ana, 'POST', `/voice/${room}/transcript`)
  await ok(beto, 'POST', `/voice/${room}/transcript/${id}/lines`, { text: 'Yo reviso el contrato' })
  const meeting = (await work()).live!.id
  a.close(); b.close()
  await until(async () => (await briefs(beto)).some((m) => m.id === meeting))
  let whole = await read(beto, meeting)
  for (let i = 0; i < 50 && !whole.files.length; i++) { await new Promise((r) => setTimeout(r, 20)); whole = await read(beto, meeting) }
  assert.equal(whole.files.length, 1)
  await ok(beto, 'POST', `/files/${whole.files[0]}/summary`, { resumen: 'Hablaron del contrato.', decisiones: ['Firmar en enero'], tareas: ['Beto: revisar el contrato', 'Buscar sala'], pendientes: ['El precio'] })
  whole = await read(ana, meeting)
  assert.equal(whole.summary!.resumen, 'Hablaron del contrato.')
  assert.deepEqual(whole.decisions.map((d) => d.text), ['Firmar en enero'])
  assert.deepEqual(whole.tasks.map((t) => [t.text, t.userId]), [['Beto: revisar el contrato', betoId], ['Buscar sala', null]])
  assert.ok((await me(beto)).tasks.some((t) => t.text === 'Beto: revisar el contrato'))
})

test('a private room keeps its meetings to itself, and a temporary one leaves them to who was there', async () => {
  const hidden = (await ok(ana, 'POST', '/channels', { name: 'Dirección', type: 'voice', private: true, roles: [] })).id
  const a = await enter(ana, hidden)
  const { id } = await ok(ana, 'POST', `/voice/${hidden}/meeting`, { template: 'client' })
  await ok(ana, 'POST', `/meetings/${id}/decisions`, { text: 'Secreta' })
  for (const [method, path, body] of [
    ['GET', `/voice/${hidden}/meeting`], ['POST', `/voice/${hidden}/meeting`, { template: 'daily' }], ['PATCH', `/voice/${hidden}/meeting`, { topic: 0 }], ['DELETE', `/voice/${hidden}/meeting`],
    ['PUT', `/voice/${hidden}/timer`, { minutes: 1 }], ['POST', `/voice/${hidden}/poll`, { question: 'x', options: ['a', 'b'] }], ['PUT', `/voice/${hidden}/poll/vote`, { option: 0 }],
    ['POST', `/voice/${hidden}/reactions`, { emoji: '👍' }], ['PUT', `/voice/${hidden}/notes`, { base: '', text: 'x' }], ['POST', `/voice/${hidden}/cards`, { text: 'x' }],
    ['GET', `/meetings/${id}`], ['PUT', `/meetings/${id}/seen`], ['POST', `/meetings/${id}/tasks`, { text: 'x' }], ['POST', `/meetings/${id}/send`],
  ] as const) assert.equal((await api.call(beto, method, '/api' + path, body)).status, 404, `${method} ${path}`)
  assert.equal((await api.call(ana, 'POST', `/api/meetings/${id}/tasks`, { text: 'x', to: betoId })).status, 400)
  a.close()
  await until(async () => (await briefs(ana)).some((m) => m.id === id))
  assert.ok(!(await briefs(beto)).some((m) => m.id === id))
  assert.ok(!(await api.call(beto, 'GET', '/api/decisions')).data.some((d: LoggedDecision) => d.text === 'Secreta'))

  const passing = (await ok(ana, 'POST', '/channels', { name: 'De paso', type: 'voice', temporary: true })).id
  const t = await enter(ana, passing), u = await enter(beto, passing)
  const brief = await ok(ana, 'POST', `/voice/${passing}/meeting`, { template: 'daily' })
  t.close(); u.close()
  for (let i = 0; i < 100 && (await me(ana)).channels.some((c) => c.id === passing); i++) await new Promise((r) => setTimeout(r, 20))
  assert.equal((await read(beto, brief.id)).channelId, null)
  assert.equal((await api.call(caro, 'GET', '/api/meetings/' + brief.id)).status, 404)
  await ok(ana, 'DELETE', '/channels/' + hidden) // Deleting a room deletes what was said in it.
  assert.equal((await api.call(ana, 'GET', '/api/meetings/' + id)).status, 404)
})

test('reactions reach who is in the room, and nobody floods it', async () => {
  const a = await enter(ana), b = await enter(beto)
  assert.equal((await api.call(caro, 'POST', `/api/voice/${room}/reactions`, { emoji: '👍' })).status, 409)
  assert.equal((await api.call(ana, 'POST', `/api/voice/${room}/reactions`, { emoji: 'hola' })).status, 400)
  await ok(ana, 'POST', `/voice/${room}/reactions`, { emoji: '🎉' })
  await until(() => b.events.some((e) => e.t === 'reaction' && e.emoji === '🎉'))
  let refused = 0
  for (let i = 0; i < 20; i++) if ((await api.call(ana, 'POST', `/api/voice/${room}/reactions`, { emoji: '👍' })).status === 429) refused++
  assert.equal(refused, 6)
  a.close(); b.close()
})
