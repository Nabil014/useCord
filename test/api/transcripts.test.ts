// Transcripts of calls: who may start and write them, how they end, and the message they become.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, test } from 'node:test'
import type { Me, Message } from '../../shared/schema.ts'
import { TINYASR_FILES, TRANSCRIPT_MIME } from '../../shared/transcription.ts'
import { startApi, until, type Api } from '../support/api.ts'

let api: Api, engine: string, admin: string, beto: string, room: string
const me = async (cookie: string): Promise<Me> => (await api.call(cookie, 'GET', '/api/me')).data
const messages = async (cookie: string, id: string): Promise<Message[]> => (await api.call(cookie, 'GET', `/api/channels/${id}/messages`)).data

/** Joins the call as the app does, and waits until the server knows. */
async function enter(cookie: string, channelId: string) {
  const ws = await api.socket(cookie)
  const userId = (await me(cookie)).user.id
  ws.send(JSON.stringify({ t: 'voice', channelId }))
  await until(() => ws.events.some((e) => e.t === 'presence' && e.voice[userId] === channelId))
  return ws
}
const presence = (ws: { events: any[] }) => ws.events.filter((e) => e.t === 'presence').at(-1)
const start = (cookie: string, id: string) => api.call(cookie, 'POST', `/api/voice/${id}/transcript`)
const stop = (cookie: string, id: string) => api.call(cookie, 'DELETE', `/api/voice/${id}/transcript`)
const say = (cookie: string, id: string, transcript: string, text: string, ago = 0) =>
  api.call(cookie, 'POST', `/api/voice/${id}/transcript/${transcript}/lines`, { text, ago })

before(async () => {
  engine = await mkdtemp(join(tmpdir(), 'usecord-engine-'))
  for (const file of Object.keys(TINYASR_FILES)) {
    await mkdir(dirname(join(engine, file)), { recursive: true })
    await writeFile(join(engine, file), 'x')
  }
  api = await startApi({ transcriptionDir: engine, transcriptGraceMs: 150 })
  admin = api.admin
  beto = await api.join('Beto')
  room = (await me(admin)).channels.find((c) => c.type === 'voice')!.id
})
after(async () => { await api.close(); await rm(engine, { recursive: true }) })

test('without the engine installed, nothing is offered', async () => {
  const bare = await startApi({ transcriptionDir: join(engine, 'no-esta') })
  try {
    assert.deepEqual((await bare.call(bare.admin, 'GET', '/api/transcription')).data, { available: false })
    const id = (await bare.call(bare.admin, 'GET', '/api/me')).data.channels.find((c: { type: string }) => c.type === 'voice').id
    assert.equal((await bare.call(bare.admin, 'POST', `/api/voice/${id}/transcript`)).status, 409) // Said plainly, not as a missing channel.
    assert.equal((await bare.call(null, 'GET', '/transcripcion/web/tinyasr.wasm')).status, 404)
  } finally { await bare.close() }
  assert.deepEqual((await api.call(admin, 'GET', '/api/transcription')).data, { available: true })
  assert.equal((await api.call(null, 'GET', '/transcripcion/web/tinyasr.wasm')).status, 200)
})

test('only someone in the call starts it, once, and everyone there is told', async () => {
  assert.equal((await start(admin, room)).status, 409)
  const a = await enter(admin, room), b = await enter(beto, room)
  const first = await start(admin, room), second = await start(beto, room)
  assert.equal(first.status, 201)
  assert.deepEqual(second.data, first.data)
  await until(() => presence(b)?.transcribing[room])
  assert.deepEqual(presence(b).transcribing[room], { id: first.data.id, by: (await me(admin)).user.id })
  await stop(beto, room) // Anyone there can end it.
  await until(() => !presence(a).transcribing[room])
  a.close(); b.close()
})

test('what was said becomes a message with a file, in the order it was said', async () => {
  const a = await enter(admin, room), b = await enter(beto, room)
  const before = (await messages(admin, room)).length
  const { id } = (await start(admin, room)).data
  assert.equal((await say(beto, room, id, 'Yo tengo los íconos.')).status, 201)
  assert.equal((await say(admin, room, id, '¿Revisamos el diseño?', 5000)).status, 201) // Said earlier, ready later.
  assert.equal((await say(admin, room, id, '   ')).status, 400)
  await stop(admin, room)
  assert.equal((await say(beto, room, id, 'El viernes.')).status, 201) // The last words are still on their way.
  await new Promise((r) => setTimeout(r, 400))
  const all = await messages(beto, room)
  assert.equal(all.length, before + 1)
  const message = all.at(-1)!
  assert.match(message.text, /^Transcripción de la llamada · 2 personas · 1 min$/)
  assert.equal(message.files[0]!.mime, TRANSCRIPT_MIME)
  const text = (await api.call(beto, 'GET', '/api/files/' + message.files[0]!.id)).data as string
  assert.match(text, /Participan: Ana, Beto/)
  assert.ok(text.indexOf('Ana: ¿Revisamos') < text.indexOf('Beto: Yo tengo'), text)
  assert.ok(text.indexOf('Beto: Yo tengo') < text.indexOf('Beto: El viernes.'), text)
  assert.equal((await say(beto, room, id, 'tarde')).status, 404)
  a.close(); b.close()
})

test('an empty room ends it, and nothing said leaves no message', async () => {
  const before = (await messages(admin, room)).length
  const a = await enter(admin, room)
  const { id } = (await start(admin, room)).data
  assert.equal((await say(admin, room, id, 'Me voy.')).status, 201)
  a.close()
  await new Promise((r) => setTimeout(r, 600))
  assert.equal((await messages(admin, room)).length, before + 1)

  const again = await enter(admin, room)
  await start(admin, room)
  await stop(admin, room)
  await new Promise((r) => setTimeout(r, 400))
  assert.equal((await messages(admin, room)).length, before + 1)
  again.close()
})

test('whoever is not in the call writes nothing into it', async () => {
  const a = await enter(admin, room)
  const { id } = (await start(admin, room)).data
  assert.equal((await say(beto, room, id, 'desde fuera')).status, 409)
  assert.equal((await stop(beto, room)).status, 409)
  await stop(admin, room)
  a.close()
})

test('deleting the room while it is being written down does no harm', async () => {
  const id = (await api.call(admin, 'POST', '/api/channels', { name: 'De paso', type: 'voice' })).data.id
  const a = await enter(admin, id)
  const transcript = (await start(admin, id)).data.id
  await say(admin, id, transcript, 'hola')
  assert.equal((await api.call(admin, 'DELETE', `/api/channels/${id}`)).status, 200)
  await new Promise((r) => setTimeout(r, 500))
  assert.equal((await api.call(admin, 'GET', '/api/me')).status, 200)
  a.close()
})

test('the people in the call follow it as it happens and mark what matters', async () => {
  const a = await enter(admin, room), b = await enter(beto, room)
  const away = await api.socket(await api.join('Dana'))
  const { id } = (await start(admin, room)).data
  const at = `/api/voice/${room}/transcript/${id}`
  await say(admin, room, id, 'Publicamos el viernes.')
  await until(() => b.events.some((e) => e.t === 'transcript-line' && e.line.text === 'Publicamos el viernes.'))
  assert.equal((await api.call(beto, 'POST', at + '/marks')).status, 201)
  assert.equal((await api.call(beto, 'POST', at + '/marks')).status, 201) // Twice in a row is one.
  await until(() => a.events.some((e) => e.t === 'transcript-mark'))
  await say(beto, room, id, 'Vale.')
  const live = (await api.call(beto, 'GET', at)).data
  assert.deepEqual(live.lines.map((l: { text: string }) => l.text), ['Publicamos el viernes.', 'Vale.'])
  assert.equal(live.marks.length, 1)
  await stop(admin, room)
  await until(() => a.events.some((e) => e.t === 'transcript-done' && !e.empty))
  assert.ok(!away.events.some((e) => e.t.startsWith('transcript-')), 'whoever is outside hears nothing of it')
  assert.equal((await api.call(beto, 'GET', at)).status, 404)
  const message = (await messages(beto, room)).at(-1)!
  const text = (await api.call(beto, 'GET', '/api/files/' + message.files[0]!.id)).data as string
  assert.match(text, /Momentos marcados\n★ \[00:0\d\] Ana: Publicamos el viernes\. \(lo marcó Beto\)/)
  assert.match(text, /Todo lo que se dijo\n★ \[00:0\d\] Ana: Publicamos/)
  a.close(); b.close(); away.close()
})

test('a summary is saved once, told to the chat, kept from others and deleted with its message', async () => {
  const a = await enter(admin, room)
  const { id } = (await start(admin, room)).data
  await say(admin, room, id, 'Publicamos el lunes.')
  await stop(admin, room)
  await until(() => a.events.some((e) => e.t === 'transcript-done' && e.file))
  const file = a.events.find((e) => e.t === 'transcript-done' && e.file).file as string
  const url = `/api/files/${file}/summary`
  assert.deepEqual((await api.call(beto, 'GET', url)).data, { summary: null })
  const written = { resumen: 'Se publica el lunes.', decisiones: ['Publicar el lunes'], tareas: [], pendientes: [] }
  assert.equal((await api.call(beto, 'POST', url, { resumen: '' })).status, 400)
  assert.equal((await api.call(admin, 'POST', url, written)).status, 201)
  await until(() => a.events.some((e) => e.t === 'summary' && e.file === file))
  assert.equal((await api.call(beto, 'POST', url, { ...written, resumen: 'Otro.' })).status, 201)
  assert.deepEqual((await api.call(beto, 'GET', url)).data, { summary: written, by: 'Ana' })
  const message = (await messages(admin, room)).at(-1)!
  assert.equal((await api.call(admin, 'DELETE', `/api/messages/${message.id}`)).status, 200)
  assert.equal((await api.call(admin, 'GET', url)).status, 404)
  a.close()
})

test('a private call is transcribed for its two people only', async () => {
  const other = await api.join('Caro')
  const dm = (await api.call(beto, 'POST', `/api/direct/${(await me(other)).user.id}`)).data.id
  const a = await enter(beto, dm)
  const { id } = (await start(beto, dm)).data
  await say(beto, dm, id, 'entre nosotros')
  for (const reply of [await start(admin, dm), await say(admin, dm, id, 'me cuelo'), await stop(admin, dm)]) assert.equal(reply.status, 404)
  assert.ok(!(dm in presence(await api.socket(admin).then(async (ws) => { await until(() => presence(ws)); return ws })).transcribing))
  await stop(beto, dm)
  await new Promise((r) => setTimeout(r, 400))
  const message = (await messages(other, dm)).at(-1)!
  assert.equal((await api.call(other, 'GET', '/api/files/' + message.files[0]!.id)).status, 200)
  assert.equal((await api.call(admin, 'GET', '/api/files/' + message.files[0]!.id)).status, 404)
  assert.equal((await api.call(admin, 'GET', `/api/files/${message.files[0]!.id}/summary`)).status, 404)
  a.close()
})
