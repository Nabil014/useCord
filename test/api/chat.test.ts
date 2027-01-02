// Editing, replies, reactions, mentions, unread marks, search and private messages.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { MAX_MESSAGE, MAX_PINS, MAX_REACTIONS } from '../../shared/schema.ts'
import type { Channel, Me, Message } from '../../shared/schema.ts'
import { startApi, until, type Api } from '../support/api.ts'

let api: Api, admin: string, ana: string, beto: string, caro: string
let general: string, secret: string
const ids: Record<string, string> = {}

const me = async (cookie: string): Promise<Me> => (await api.call(cookie, 'GET', '/api/me')).data
const post = async (cookie: string, channel: string, body: object) => api.call(cookie, 'POST', `/api/channels/${channel}/messages`, body)
const say = async (cookie: string, channel: string, text: string): Promise<Message> => (await post(cookie, channel, { text })).data
const history = async (cookie: string, channel: string, query = ''): Promise<Message[]> =>
  (await api.call(cookie, 'GET', `/api/channels/${channel}/messages${query}`)).data
const search = async (cookie: string, q: string): Promise<Message[]> => (await api.call(cookie, 'GET', '/api/search?q=' + encodeURIComponent(q))).data

before(async () => {
  api = await startApi()
  admin = ana = api.admin
  beto = await api.join('Beto')
  caro = await api.join('Caro Luz')
  for (const [name, cookie] of [['ana', ana], ['beto', beto], ['caro', caro]] as const) ids[name] = (await me(cookie)).user.id
  general = (await me(ana)).channels.find((c) => c.type === 'text')!.id
  secret = (await api.call(admin, 'POST', '/api/channels', { name: 'env', type: 'text', private: true })).data.id
})
after(() => api.close())

test('only the author edits; the edit reaches everyone and updates quotes', async () => {
  const first = await say(beto, general, 'Reunión a las 10')
  const reply = (await post(caro, general, { text: 'voy', replyTo: first.id })).data as Message
  assert.deepEqual([reply.replyAuthor, reply.replyText], ['Beto', 'Reunión a las 10'])
  const ws = await api.socket(caro)
  assert.equal((await api.call(admin, 'PATCH', `/api/messages/${first.id}`, { text: 'x' })).status, 403)
  assert.equal((await api.call(beto, 'PATCH', `/api/messages/${first.id}`, { text: '' })).status, 400)
  const edited = (await api.call(beto, 'PATCH', `/api/messages/${first.id}`, { text: 'Reunión a las 11' })).data
  assert.ok(edited.edited)
  await until(() => ws.events.some((e) => e.t === 'message-updated' && e.message.id === reply.id && e.message.replyText === 'Reunión a las 11'))
  await api.call(beto, 'DELETE', `/api/messages/${first.id}`)
  const after = (await history(caro, general)).find((m) => m.id === reply.id)!
  assert.deepEqual([after.replyTo, after.replyAuthor, after.replyText], [first.id, null, null])
  ws.close()
})

test('long messages are kept whole, up to the limit', async () => {
  // Three bytes per character, and characters that JSON escapes.
  for (const long of ['字'.repeat(MAX_MESSAGE), 'a' + '\u0001'.repeat(MAX_MESSAGE - 2) + 'b']) {
    const sent = await post(beto, general, { text: long })
    assert.deepEqual([sent.status, sent.data.text === long], [201, true])
    const edited = await api.call(beto, 'PATCH', `/api/messages/${sent.data.id}`, { text: long })
    assert.deepEqual([edited.status, edited.data.text === long], [200, true])
    assert.equal((await post(beto, general, { text: long + 'b' })).status, 400)
    assert.equal((await api.call(beto, 'PATCH', `/api/messages/${sent.data.id}`, { text: long + 'b' })).status, 400)
    assert.equal((await api.call(beto, 'DELETE', `/api/messages/${sent.data.id}`)).status, 200)
  }
})

test('a reply cannot quote another channel', async () => {
  const hidden = await say(admin, secret, 'clave secreta')
  assert.equal((await post(beto, general, { text: 'mira', replyTo: hidden.id })).status, 400)
})

test('a forwarded message keeps its author and its file, and mentions nobody again', async () => {
  const other = (await api.call(admin, 'POST', '/api/channels', { name: 'avisos', type: 'text' })).data.id
  const file = (await api.call(beto, 'POST', '/api/files?name=plan.txt', Buffer.from('el plan'))).data.id
  const original = (await post(beto, general, { text: '@Caro Luz mira', fileIds: [file] })).data as Message
  const forward = (who: string, id: number, to: string) => api.call(who, 'POST', `/api/messages/${id}/forward`, { to })
  const ws = await api.socket(caro)
  const sent = await forward(ana, original.id, other)
  const copy = sent.data as Message
  assert.deepEqual([sent.status, copy.channelId, copy.userId, copy.text, copy.files[0]!.name, copy.forwardedFrom, copy.mentions], [201, other, ids.ana, '@Caro Luz mira', 'plan.txt', 'Beto', []])
  await until(() => ws.events.some((e) => e.t === 'message' && e.message.id === copy.id))
  // Forwarding a copy still names whoever wrote it, and its text can't be changed under that name.
  assert.equal((await forward(caro, copy.id, general)).data.forwardedFrom, 'Beto')
  assert.equal((await api.call(ana, 'PATCH', `/api/messages/${copy.id}`, { text: 'otra cosa' })).status, 403)
  // Each one has its own file: deleting the original leaves the copy whole.
  assert.notEqual(copy.files[0]!.id, original.files[0]!.id)
  assert.equal((await api.call(beto, 'DELETE', `/api/messages/${original.id}`)).status, 200)
  assert.equal((await api.call(caro, 'GET', `/api/files/${copy.files[0]!.id}`)).data, 'el plan')
  assert.equal((await forward(ana, original.id, general)).status, 404)
  ws.close()
})

test('reactions toggle, and only with one emoji', async () => {
  const m = await say(ana, general, 'listo')
  const react = (who: string, emoji: string) => api.call(who, 'POST', `/api/messages/${m.id}/reactions`, { emoji })
  await react(beto, '👍')
  assert.deepEqual((await react(caro, '👍')).data.reactions, [{ emoji: '👍', users: [ids.beto, ids.caro], supers: [] }])
  assert.deepEqual((await react(beto, '👍')).data.reactions, [{ emoji: '👍', users: [ids.caro], supers: [] }])
  for (const one of ['🦆', '👍🏽', '🇦🇷', '👩‍💻', '#️⃣']) assert.equal((await react(beto, one)).data.reactions.at(-1).emoji, one)
  // The heart without its variation selector would look the same and be counted apart.
  for (const bad of ['<script>', '', 'a', '1', '🦆🦆', '🦆 ', '\u2764', '🇦', '👍'.repeat(500)]) assert.equal((await react(beto, bad)).status, 400, bad)
})

test('a message has a limit of different emojis, not of people', async () => {
  const m = await say(ana, general, 'muchas')
  const react = (who: string, emoji: string, big = false) => api.call(who, 'POST', `/api/messages/${m.id}/reactions`, { emoji, super: big })
  const many = Array.from({ length: MAX_REACTIONS + 1 }, (_, i) => String.fromCodePoint(0x1f400 + i))
  for (const emoji of many.slice(0, -1)) assert.equal((await react(beto, emoji)).status, 200)
  assert.equal((await react(caro, many.at(-1)!)).status, 409)
  assert.equal((await react(caro, many[0]!)).status, 200)
  assert.equal((await react(beto, many[0]!, true)).status, 200)
  assert.equal((await react(beto, many[1]!)).status, 200) // Taken back: there is room again.
  assert.equal((await react(caro, many.at(-1)!)).status, 200)
})

test('a super reaction replaces the normal one, and the same again takes it back', async () => {
  const m = await say(ana, general, 'publicado')
  const react = async (who: string, big?: unknown) => api.call(who, 'POST', `/api/messages/${m.id}/reactions`, { emoji: '🎉', super: big })
  const ws = await api.socket(caro)
  await react(caro)
  await react(beto)
  assert.deepEqual((await react(beto, true)).data.reactions, [{ emoji: '🎉', users: [ids.caro, ids.beto], supers: [ids.beto] }])
  await until(() => ws.events.some((e) => e.t === 'message-updated' && e.message.id === m.id && e.message.reactions[0]?.supers.includes(ids.beto!)))
  assert.deepEqual((await history(caro, general)).find((x) => x.id === m.id)!.reactions[0]!.supers, [ids.beto])
  assert.deepEqual((await react(beto, false)).data.reactions[0].supers, [])
  await react(beto, true)
  assert.deepEqual((await react(beto, true)).data.reactions, [{ emoji: '🎉', users: [ids.caro], supers: [] }])
  assert.equal((await react(beto, 'sí')).status, 400)
  ws.close()
})

test('mentions reach only people who can see the channel', async () => {
  assert.deepEqual((await say(ana, general, 'hola @beto y @Caro Luz.')).mentions.sort(), [ids.beto, ids.caro].sort())
  assert.deepEqual((await say(ana, general, 'correo ana@beto.com, @Betox')).mentions, [])
  assert.deepEqual((await say(ana, general, '@todos a comer')).mentions.sort(), [ids.beto, ids.caro].sort())
  assert.deepEqual((await say(ana, secret, '@Beto y @todos')).mentions, [])
  assert.deepEqual((await say(ana, general, '`@beto`\n```\n@todos\n```')).mentions, [])
  assert.deepEqual((await api.call(beto, 'GET', `/api/channels/${general}/people`)).data.length, 3)
  assert.deepEqual((await api.call(ana, 'GET', `/api/channels/${secret}/people`)).data, [ids.ana])
})

test('unread and mentions wait until they are read', async () => {
  const before = (await me(beto)).unread[general]!
  assert.ok(before.count >= 4 && before.mentions === 2, JSON.stringify(before))
  assert.equal((await me(beto)).unread[secret], undefined)
  const last = (await history(beto, general)).at(-1)!
  await api.call(beto, 'POST', `/api/channels/${general}/read`, { id: last.id })
  assert.equal((await me(beto)).unread[general], undefined)
})

test('pinning is for whoever manages the channel, and everyone sees it', async () => {
  const pin = (who: string, id: number, method = 'PUT') => api.call(who, method, `/api/messages/${id}/pin`)
  const pins = async (who: string) => ((await api.call(who, 'GET', `/api/channels/${general}/pins`)).data as Message[]).map((m) => m.id)
  const [first, second] = [await say(beto, general, 'horario'), await say(ana, general, 'enlaces')]
  assert.equal(first.pinned, null)
  assert.equal((await pin(beto, first.id)).status, 403)
  const ws = await api.socket(caro)
  const done = (await pin(admin, first.id)).data as Message
  assert.ok(done.pinned)
  assert.equal(done.pinnedBy, 'Ana')
  await until(() => ws.events.some((e) => e.t === 'message-updated' && e.message.id === first.id && e.message.pinned))
  ws.close()
  await until(() => Date.now() > done.pinned!)
  await pin(admin, second.id)
  assert.equal((await pin(admin, first.id)).data.pinned, done.pinned) // Again changes nothing.
  assert.deepEqual(await pins(beto), [second.id, first.id])
  assert.equal((await pin(beto, first.id, 'DELETE')).status, 403)
  assert.equal((await pin(admin, first.id, 'DELETE')).data.pinned, null)
  await api.call(ana, 'DELETE', `/api/messages/${second.id}`)
  assert.deepEqual(await pins(beto), [])
  const log = JSON.stringify((await api.call(admin, 'GET', '/api/audit')).data)
  assert.ok(log.includes('Fijó un mensaje') && log.includes('Desfijó un mensaje') && !log.includes('horario'))
})

test('a conversation has a limit of pinned messages', async () => {
  const channel = (await api.call(admin, 'POST', '/api/channels', { name: 'fijados', type: 'text' })).data.id
  const all: Message[] = []
  for (let i = 0; i <= MAX_PINS; i++) all.push(await say(ana, channel, `nota ${i}`))
  const pin = async (m: Message, method = 'PUT') => (await api.call(ana, method, `/api/messages/${m.id}/pin`)).status
  for (const m of all.slice(0, MAX_PINS)) assert.equal(await pin(m), 200)
  assert.equal(await pin(all[MAX_PINS]!), 409)
  await pin(all[0]!, 'DELETE')
  assert.equal(await pin(all[MAX_PINS]!), 200)
})

test('search ignores accents and never shows what you cannot see', async () => {
  await say(beto, general, 'La Reunión general')
  await say(admin, secret, 'reunion privada')
  assert.deepEqual((await search(beto, 'reunion')).map((m) => m.text), ['La Reunión general'])
  assert.equal((await search(admin, 'REUNIÓN')).length, 2)
  assert.deepEqual(await search(beto, 'clave'), [])
  assert.deepEqual(await search(beto, '%_'), []) // Not wildcards.
  assert.equal((await api.call(beto, 'GET', '/api/search?q=a')).status, 400)
})

test('jumping to an old message loads everything from there on', async () => {
  const old = await say(ana, general, 'marca antigua')
  for (let i = 0; i < 60; i++) await say(ana, general, `relleno ${i}`)
  assert.ok(!(await history(beto, general)).some((m) => m.id === old.id))
  const since = await history(beto, general, `?since=${old.id}`)
  assert.deepEqual([since[0]!.id, since.length], [old.id, 61])
})

test('private messages belong to two people, not even to administrators', async () => {
  const eventsOfAdmin = await api.socket(admin)
  const talk = (await api.call(beto, 'POST', `/api/direct/${ids.caro}`)).data as Channel
  assert.deepEqual([talk.name, talk.peer], ['Caro Luz', ids.caro])
  assert.equal((await api.call(caro, 'POST', `/api/direct/${ids.beto}`)).data.id, talk.id)
  assert.equal((await me(caro)).channels.find((c) => c.id === talk.id)!.name, 'Beto')
  const file = (await api.call(beto, 'POST', '/api/files?name=sueldo.txt', Buffer.from('x'))).data.id
  const sent = (await post(beto, talk.id, { text: 'entre nosotros', fileIds: [file] })).data as Message
  assert.ok(!(await me(admin)).channels.some((c) => c.id === talk.id))
  const tries = [
    ['GET', `/api/channels/${talk.id}/messages`], ['POST', `/api/channels/${talk.id}/messages`, { text: 'x' }],
    ['GET', `/api/channels/${talk.id}/pins`], ['PUT', `/api/messages/${sent.id}/pin`], ['DELETE', `/api/messages/${sent.id}/pin`],
    ['GET', `/api/channels/${talk.id}/people`], ['POST', `/api/channels/${talk.id}/read`, { id: sent.id }],
    ['PATCH', `/api/messages/${sent.id}`, { text: 'x' }], ['DELETE', `/api/messages/${sent.id}`],
    ['POST', `/api/messages/${sent.id}/reactions`, { emoji: '👍' }], ['GET', `/api/files/${file}`],
    ['PATCH', `/api/channels/${talk.id}`, { private: false }], ['DELETE', `/api/channels/${talk.id}`],
    ['POST', `/api/voice/${talk.id}/token`], ['POST', `/api/voice/${talk.id}/screen`],
  ] as const
  for (const [method, path, body] of tries) assert.equal((await api.call(admin, method, path, body)).status, 404, `${method} ${path}`)
  assert.equal((await api.call(caro, 'GET', `/api/files/${file}`)).status, 200)
  const logged = async () => (await api.call(admin, 'GET', '/api/audit')).data.length, before = await logged()
  // Either of the two can pin, also what the other wrote, and it isn't in the administrators' log.
  assert.equal((await api.call(caro, 'PUT', `/api/messages/${sent.id}/pin`)).data.pinnedBy, 'Caro Luz')
  assert.equal((await api.call(beto, 'GET', `/api/channels/${talk.id}/pins`)).data.length, 1)
  assert.equal(await logged(), before)
  assert.equal((await api.call(beto, 'DELETE', `/api/messages/${sent.id}/pin`)).status, 200)
  // A private call: only the two, seen only by the two, with no moderator.
  assert.ok((await api.call(beto, 'POST', `/api/voice/${talk.id}/token`)).data.token)
  const [mine, hers] = [await api.socket(beto), await api.socket(caro)]
  mine.send(JSON.stringify({ t: 'voice', channelId: talk.id }))
  await until(() => hers.events.some((e) => e.t === 'presence' && e.voice[ids.beto!] === talk.id))
  assert.equal((await api.call(admin, 'DELETE', `/api/voice/${talk.id}/participants/${ids.beto}`)).status, 404)
  mine.close(); hers.close()
  assert.deepEqual(await search(admin, 'entre nosotros'), [])
  await api.call(admin, 'PUT', '/api/layout', { categories: [], channels: [{ id: talk.id, categoryId: null }] })
  await say(ana, general, 'fin')
  await until(() => eventsOfAdmin.events.some((e) => e.t === 'message' && e.message.text === 'fin'))
  const seen = JSON.stringify(eventsOfAdmin.events)
  for (const hidden of [talk.id, 'entre nosotros']) assert.ok(!seen.includes(hidden), hidden)
  eventsOfAdmin.close()
  await api.call(admin, 'DELETE', `/api/members/${ids.caro}`)
  assert.equal((await post(beto, talk.id, { text: '¿estás?' })).status, 409)
  assert.equal((await history(beto, talk.id)).length, 1) // The history stays.
})

test('a message carries several files in order, and they go, travel and are found with it', async () => {
  const add = async (who: string, name: string) => (await api.call(who, 'POST', `/api/files?name=${name}`, Buffer.from(name))).data.id as string
  const [uno, dos, ajeno] = [await add(beto, 'uno.txt'), await add(beto, 'dos.txt'), await add(ana, 'ajeno.txt')]
  assert.ok(uno && dos && ajeno)
  for (const fileIds of [[uno, ajeno], [uno, uno], Array.from({ length: 11 }, () => uno)]) assert.equal((await post(beto, general, { fileIds })).status, 400)
  const sent = (await post(beto, general, { fileIds: [dos, uno] })).data as Message
  assert.deepEqual(sent.files.map((f) => f.name), ['dos.txt', 'uno.txt'])
  const found = (await api.call(ana, 'GET', '/api/search?q=uno.txt')).data as Message[]
  assert.deepEqual(found.map((m) => m.id), [sent.id])
  const reply = (await post(ana, general, { text: 'visto', replyTo: sent.id })).data as Message
  assert.equal(reply.replyText, 'dos.txt')
  const copy = (await api.call(ana, 'POST', `/api/messages/${sent.id}/forward`, { to: general })).data as Message
  assert.deepEqual(copy.files.map((f) => f.name), ['dos.txt', 'uno.txt'])
  assert.equal((await api.call(beto, 'DELETE', `/api/messages/${sent.id}`)).status, 200)
  for (const f of sent.files) assert.equal((await api.call(beto, 'GET', `/api/files/${f.id}`)).status, 404)
  for (const f of copy.files) assert.equal((await api.call(beto, 'GET', `/api/files/${f.id}`)).status, 200)
})
