// Every way into a private channel, tried by someone who is not in its team.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type { Channel, Me } from '../../shared/schema.ts'
import { startApi, until, type Api } from '../support/api.ts'

let api: Api, admin: string, inside: string, outside: string
let insideId: string, outsideId: string, team: string, secret: string, secretVoice: string, category: string

const me = async (cookie: string): Promise<Me> => (await api.call(cookie, 'GET', '/api/me')).data
const names = async (cookie: string) => (await me(cookie)).channels.map((c: Channel) => c.name)

before(async () => {
  api = await startApi({ sweepMs: 20, temporaryGraceMs: 200 })
  admin = api.admin
  inside = await api.join('Dani')
  outside = await api.join('Eva')
  insideId = (await me(inside)).user.id
  outsideId = (await me(outside)).user.id
  team = (await api.call(admin, 'POST', '/api/roles', { name: 'Administración' })).data.id
  await api.call(admin, 'PUT', `/api/members/${insideId}/roles`, { roles: [team] })
  category = (await api.call(admin, 'POST', '/api/categories', { name: 'Reservado' })).data.id
  const make = async (name: string, type: string) =>
    (await api.call(admin, 'POST', '/api/channels', { name, type, private: true, roles: [team], categoryId: category })).data.id
  secret = await make('env', 'text')
  secretVoice = await make('Dirección', 'voice')
})
after(() => api.close())

test('a private channel is listed only for its team and administrators', async () => {
  assert.ok((await names(admin)).includes('env'))
  assert.ok((await names(inside)).includes('env'))
  assert.ok(!(await names(outside)).includes('env'))
  assert.deepEqual((await me(outside)).categories, []) // The category's name stays hidden too.
  assert.equal((await me(inside)).categories.length, 1)
  assert.equal((await me(inside)).channels.find((c) => c.id === secret)!.roles, undefined)
})

test('messages, files and calls are closed to outsiders', async () => {
  const file = (await api.call(inside, 'POST', '/api/files?name=claves.txt', Buffer.from('x'))).data.id
  const sent = await api.call(inside, 'POST', `/api/channels/${secret}/messages`, { text: 'hola', fileIds: [file] })
  assert.equal(sent.status, 201)
  const tries = [
    ['GET', `/api/channels/${secret}/messages`],
    ['POST', `/api/channels/${secret}/messages`, { text: 'me cuelo' }],
    ['DELETE', `/api/messages/${sent.data.id}`],
    ['GET', `/api/channels/${secret}/pins`],
    ['PUT', `/api/messages/${sent.data.id}/pin`],
    ['DELETE', `/api/messages/${sent.data.id}/pin`],
    ['GET', `/api/channels/${secret}/readers`],
    ['PUT', `/api/messages/${sent.data.id}/ack`],
    ['POST', `/api/channels/${secret}/call`, { reason: 'me cuelo' }],
    ['GET', `/api/files/${file}`],
    ['POST', `/api/voice/${secretVoice}/token`],
    ['POST', `/api/voice/${secretVoice}/screen`],
    ['POST', `/api/voice/${secretVoice}/door`, { user: crypto.randomUUID(), open: true }],
    ['DELETE', `/api/voice/${secretVoice}/screen`],
    ['POST', `/api/voice/${secretVoice}/transcript`],
    ['POST', `/api/voice/${secretVoice}/transcript/${crypto.randomUUID()}/lines`, { text: 'me cuelo' }],
    ['DELETE', `/api/voice/${secretVoice}/transcript`],
    ['GET', `/api/voice/${secretVoice}/transcript/${crypto.randomUUID()}`],
    ['GET', `/api/files/${crypto.randomUUID()}/summary`],
    ['POST', `/api/voice/${secretVoice}/transcript/${crypto.randomUUID()}/marks`],
  ] as const
  for (const [method, path, body] of tries) {
    assert.equal((await api.call(outside, method, path, body)).status, 404, `${method} ${path}`)
  }
  // Forwarding needs to see both where it comes from and where it goes.
  const open = (await me(outside)).channels.find((c) => c.name === 'general')!.id
  const theirs = (await api.call(outside, 'POST', `/api/channels/${open}/messages`, { text: 'para dentro' })).data.id
  assert.equal((await api.call(outside, 'POST', `/api/messages/${sent.data.id}/forward`, { to: open })).status, 404)
  assert.equal((await api.call(outside, 'POST', `/api/messages/${theirs}/forward`, { to: secret })).status, 404)
  // A private conversation is closed to administrators too.
  const talk = (await api.call(inside, 'POST', `/api/direct/${outsideId}`)).data.id
  assert.equal((await api.call(admin, 'POST', `/api/messages/${theirs}/forward`, { to: talk })).status, 404)
  // Out of a private channel it says who wrote it, never where.
  const out = await api.call(inside, 'POST', `/api/messages/${sent.data.id}/forward`, { to: open })
  assert.equal(out.status, 201)
  assert.ok(!JSON.stringify(out.data).includes(secret))
  assert.equal((await api.call(outside, 'GET', `/api/files/${out.data.files[0].id}`)).status, 200)
  assert.equal((await api.call(outside, 'GET', `/api/files/${file}`)).status, 404)
  assert.equal((await api.call(inside, 'GET', `/api/files/${file}`)).status, 200)
  assert.ok((await api.call(inside, 'POST', `/api/voice/${secretVoice}/token`)).data.token)
})

test('live events and presence do not leak', async () => {
  const [mine, theirs] = [await api.socket(inside), await api.socket(outside)]
  mine.send(JSON.stringify({ t: 'voice', channelId: secretVoice, muted: true, deaf: true, camera: true }))
  theirs.send(JSON.stringify({ t: 'voice', channelId: secretVoice })) // Claiming to be there.
  const sent = await api.call(inside, 'POST', `/api/channels/${secret}/messages`, { text: 'secreto' })
  await api.call(inside, 'DELETE', `/api/messages/${sent.data.id}`)
  await api.call(admin, 'PATCH', `/api/channels/${secret}`, { name: 'env-nuevo' })
  await until(() => mine.events.some((e) => e.t === 'message-deleted') && theirs.events.some((e) => e.t === 'channels'))
  assert.ok(mine.events.some((e) => e.t === 'presence' && e.voice[insideId] === secretVoice && e.muted.includes(insideId) && e.deaf.includes(insideId) && e.cameras.includes(insideId)))
  assert.ok(theirs.events.every((e) => e.t !== 'presence' || (!e.muted.includes(insideId) && !e.deaf.includes(insideId) && !e.cameras.includes(insideId))))
  assert.ok(mine.events.some((e) => e.t === 'presence' && e.ages[secretVoice]! >= 0)) // The room's clock.
  const seen = JSON.stringify(theirs.events)
  for (const hidden of [secret, secretVoice, 'secreto', 'env-nuevo', 'Reservado']) assert.ok(!seen.includes(hidden), hidden)
  const status = (who: string, text: string) => api.call(who, 'PUT', `/api/voice/${secretVoice}/status`, { status: text })
  assert.equal((await status(outside, 'colado')).status, 404)
  assert.equal((await status(admin, 'desde fuera')).status, 403) // Sees the room, but isn't in it.
  assert.equal((await status(inside, 'plan reservado')).status, 200)
  await until(() => mine.events.some((e) => e.t === 'presence' && e.topics[secretVoice] === 'plan reservado'))
  assert.ok(!JSON.stringify(theirs.events).includes('plan reservado'))
  mine.send(JSON.stringify({ t: 'voice', channelId: null })) // The last one leaves, and the status with them.
  await until(() => { const last = mine.events.findLast((e) => e.t === 'presence'); return !!last && !(secretVoice in last.topics) && !(secretVoice in last.ages) })
  mine.close(); theirs.close()
})

test('who is writing is told only to others who can see the chat', async () => {
  const [mine, theirs, boss] = [await api.socket(inside), await api.socket(outside), await api.socket(admin)]
  const open = (await me(outside)).channels.find((c) => c.name === 'general')!.id
  const talk = (await api.call(inside, 'POST', `/api/direct/${outsideId}`)).data.id
  const heard = (ws: typeof mine) => ws.events.filter((e) => e.t === 'typing').map((e) => [e.channelId, e.userId])
  const write = (ws: typeof mine, channelId: string) => ws.send(JSON.stringify({ t: 'typing', channelId, typing: true }))
  write(theirs, secret) // From outside: nobody hears it.
  write(mine, secret)
  write(mine, talk)
  write(theirs, open) // Sent last on their side; once it arrives, the first one was dealt with.
  await until(() => heard(boss).length === 2 && heard(theirs).length === 1 && heard(mine).length === 1)
  assert.deepEqual(heard(theirs), [[talk, insideId]]) // Not the private channel.
  assert.deepEqual(heard(mine), [[open, outsideId]]) // Nothing about itself, nor the outsider's try.
  // The administrator isn't in the private conversation.
  assert.deepEqual(heard(boss).sort(), [[secret, insideId], [open, outsideId]].sort())
  for (const ws of [mine, theirs, boss]) ws.close()
})

test('silencing a channel is personal, and only for channels you can see', async () => {
  const [theirs, mine] = [await api.socket(outside), await api.socket(inside)]
  const open = (await me(outside)).channels.find((c) => c.name === 'general')!.id
  const mute = (cookie: string, id: string, muted: boolean) => api.call(cookie, 'PUT', `/api/channels/${id}/mute`, { muted })
  assert.equal((await mute(outside, secret, true)).status, 404)
  assert.equal((await mute(outside, open, true)).status, 200)
  await until(() => theirs.events.some((e) => e.t === 'channel-muted'))
  assert.deepEqual((await me(outside)).muted, [open])
  assert.deepEqual((await me(inside)).muted, [])
  assert.ok(!mine.events.some((e) => e.t === 'channel-muted')) // Nobody else learns of it.
  assert.equal((await mute(outside, open, false)).status, 200)
  assert.deepEqual((await me(outside)).muted, [])
  for (const ws of [theirs, mine]) ws.close()
})

test('losing the team closes everything at once; joining it opens it', async () => {
  const ws = await api.socket(inside)
  await api.call(admin, 'PUT', `/api/members/${insideId}/roles`, { roles: [] })
  await until(() => ws.events.some((e) => e.t === 'channels' && !e.channels.some((c: Channel) => c.id === secret)))
  assert.equal((await api.call(inside, 'GET', `/api/channels/${secret}/messages`)).status, 404)
  await api.call(admin, 'PUT', `/api/members/${outsideId}/roles`, { roles: [team] })
  assert.equal((await api.call(outside, 'GET', `/api/channels/${secret}/messages`)).status, 200)
  await api.call(admin, 'DELETE', `/api/roles/${team}`) // Deleting the team leaves it to administrators.
  assert.equal((await api.call(outside, 'GET', `/api/channels/${secret}/messages`)).status, 404)
  assert.equal((await api.call(admin, 'GET', `/api/channels/${secret}/messages`)).status, 200)
  ws.close()
})

test('only administrators manage channels, categories and teams', async () => {
  const general = (await me(outside)).channels[0]!.id
  const tries = [
    ['POST', '/api/channels', { name: 'x', type: 'text' }],
    ['PATCH', `/api/channels/${general}`, { private: true }],
    ['DELETE', `/api/channels/${general}`],
    ['POST', '/api/categories', { name: 'x' }],
    ['PATCH', `/api/categories/${category}`, { name: 'x' }],
    ['DELETE', `/api/categories/${category}`],
    ['PUT', '/api/layout', { categories: [], channels: [] }],
    ['POST', '/api/roles', { name: 'x' }],
    ['PUT', `/api/members/${outsideId}/roles`, { roles: [] }],
  ] as const
  for (const [method, path, body] of tries) {
    assert.equal((await api.call(outside, method, path, body)).status, 403, `${method} ${path}`)
  }
})

test('moderating a call is for administrators who can see the room', async () => {
  const room = (await me(admin)).channels.find((c) => c.name === 'Sala principal')!.id
  for (const [method, path] of [['POST', 'mute'], ['DELETE', ''], ['POST', 'move']] as const) {
    const url = `/api/voice/${room}/participants/${insideId}${path && '/' + path}`
    assert.equal((await api.call(outside, method, url, { to: room })).status, 403, url)
    assert.equal((await api.call(admin, method, url, { to: room })).status, 404, url) // Nobody is there.
  }
})

test('order, names and categories', async () => {
  const { channels } = await me(admin)
  const reversed = [...channels].reverse().map((c) => ({ id: c.id, categoryId: category }))
  assert.equal((await api.call(admin, 'PUT', '/api/layout', { categories: [category], channels: reversed })).status, 200)
  assert.deepEqual((await me(admin)).channels.map((c) => c.id), reversed.map((c) => c.id))
  await api.call(admin, 'PATCH', `/api/categories/${category}`, { name: 'Laburo' })
  assert.equal((await me(admin)).categories[0]!.name, 'Laburo')
  await api.call(admin, 'DELETE', `/api/categories/${category}`)
  assert.equal((await me(admin)).channels.length, channels.length) // Channels survive their category.
})

test('temporary rooms: only an administrator opens one and it goes away when empty', async () => {
  assert.equal((await api.call(outside, 'POST', '/api/channels', { name: 'x', type: 'voice', temporary: true })).status, 403)
  assert.equal((await api.call(admin, 'POST', '/api/channels', { name: 'x', type: 'voice', temporary: true, private: true })).status, 400)
  assert.equal((await api.call(admin, 'POST', '/api/channels', { name: 'x', type: 'text', temporary: true })).status, 400)
  const room = (await api.call(admin, 'POST', '/api/channels', { name: 'Café', type: 'voice', temporary: true })).data.id
  const ws = await api.socket(outside)
  ws.send(JSON.stringify({ t: 'voice', channelId: room }))
  await new Promise((r) => setTimeout(r, 400))
  assert.ok((await names(admin)).includes('Café')) // Someone is in it.
  ws.send(JSON.stringify({ t: 'voice', channelId: null }))
  for (let i = 0; i < 100 && (await names(admin)).includes('Café'); i++) await new Promise((r) => setTimeout(r, 20))
  assert.ok(!(await names(admin)).includes('Café'))
  ws.close()
})

test('a voice room has its own chat, only for those who can see the room', async () => {
  const room = (await api.call(admin, 'POST', '/api/channels', { name: 'Sala con chat', type: 'voice', private: true, roles: [] })).data.id
  const path = `/api/channels/${room}/messages`
  assert.equal((await api.call(admin, 'POST', path, { text: 'solo para quien ve la sala' })).status, 201)
  assert.equal((await api.call(outside, 'GET', path)).status, 404)
  assert.equal((await api.call(outside, 'POST', path, { text: 'hola' })).status, 404)
  assert.ok(!(room in (await me(outside)).unread))
  await api.call(admin, 'PATCH', `/api/channels/${room}`, { private: false })
  assert.equal((await api.call(outside, 'GET', path)).data[0].text, 'solo para quien ve la sala')
  assert.equal((await api.call(outside, 'POST', path, { text: 'hola' })).status, 201)
})

test('a group is closed to whoever is not in it, administrators included', async () => {
  const third = await api.join('Fede')
  const people = [outsideId, (await me(third)).user.id]
  const id = (await api.call(inside, 'POST', '/api/groups', { people })).data.id
  for (const [method, path, body] of [
    ['GET', `/api/channels/${id}/messages`], ['PATCH', `/api/groups/${id}`, { name: 'mio' }],
    ['POST', `/api/groups/${id}/people`, { people }], ['DELETE', `/api/groups/${id}/people/me`],
  ] as const) assert.equal((await api.call(admin, method, path, body)).status, 404, `${method} ${path}`)
})
