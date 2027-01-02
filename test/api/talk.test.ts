// Talking to someone with a reason, and being let in to a private room without seeing what is written in it.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type { Channel, HelpRequest, Me } from '../../shared/schema.ts'
import { startApi, until, type Api } from '../support/api.ts'

let api: Api, ana: string, beto: string, caro: string, betoId: string, caroId: string, secret: string
const me = async (cookie: string): Promise<Me> => (await api.call(cookie, 'GET', '/api/me')).data
const talk = (cookie: string, body: object) => api.call(cookie, 'POST', '/api/talk', body)
const enter = (ws: Awaited<ReturnType<Api['socket']>>, channelId: string | null) => ws.send(JSON.stringify({ t: 'voice', channelId }))
const last = (ws: { events: any[] }, t: string) => ws.events.findLast((e) => e.t === t)

before(async () => {
  api = await startApi({ sweepMs: 20, guestGraceMs: 150 })
  ana = api.admin
  beto = await api.join('Beto'); caro = await api.join('Caro')
  betoId = (await me(beto)).user.id; caroId = (await me(caro)).user.id
  const team = (await api.call(ana, 'POST', '/api/roles', { name: 'Dirección' })).data.id
  await api.call(ana, 'PUT', `/api/members/${betoId}/roles`, { roles: [team] })
  secret = (await api.call(ana, 'POST', '/api/channels', { name: 'Dirección', type: 'voice', private: true, roles: [team] })).data.id
})
after(() => api.close())

test('a call always has a reason, which stays as a request', async () => {
  const ws = await api.socket(beto)
  assert.equal((await talk(caro, { how: 'call', to: betoId })).status, 400)
  assert.equal((await talk(caro, { how: 'call', to: caroId, text: 'x' })).status, 400)
  const r = (await talk(caro, { how: 'call', to: betoId, text: '¿Cómo va la entrega?' })).data as HelpRequest
  assert.ok(r.called && r.status === 'waiting')
  await until(() => ws.events.some((e) => e.t === 'request' && e.how === 'call' && e.request.id === r.id))
  const again = (await talk(beto, { how: 'call', to: caroId, request: r.id })).data as HelpRequest // The other one calls back about it.
  assert.equal(again.id, r.id)
  assert.equal((await talk(ana, { how: 'call', to: betoId, request: r.id })).status, 404) // It isn't theirs.
  await api.call(caro, 'POST', `/api/requests/${r.id}`, { action: 'resolve' })
  assert.equal((await talk(caro, { how: 'call', to: betoId, request: r.id })).status, 404)
  const later = (await api.call(caro, 'POST', '/api/requests', { kind: 'question', to: betoId, text: 'En un rato', later: true })).data as HelpRequest
  assert.ok(later.later! > Date.now() + 14 * 60_000)
  ws.close()
})

test('the door of a private room: knocking, being let in only to talk, and out again', async () => {
  const [inside, outside] = [await api.socket(beto), await api.socket(caro)]
  assert.equal((await talk(caro, { how: 'knock', to: betoId, text: 'hola' })).status, 409) // Not in a room.
  enter(inside, secret)
  await until(() => last(outside, 'presence')?.busy[betoId] === 'room')
  assert.ok(!JSON.stringify(outside.events).includes(secret)) // Nor which one.
  const door = (who: string, open: boolean) => api.call(who, 'POST', `/api/voice/${secret}/door`, { user: caroId, open })
  assert.equal((await door(beto, true)).status, 409) // Nobody asked.
  assert.equal((await talk(caro, { how: 'knock', to: betoId, text: 'Una firma' })).status, 201)
  assert.equal((await talk(caro, { how: 'knock', to: betoId, text: 'otra' })).status, 409)
  await until(() => last(inside, 'knock')?.text === 'Una firma')
  assert.equal((await door(caro, true)).status, 404)
  assert.equal((await door(ana, true)).status, 403) // Sees the room, but isn't in it.
  assert.equal((await api.call(caro, 'POST', `/api/voice/${secret}/token`)).status, 404)
  assert.equal((await door(beto, true)).status, 200)
  await until(() => last(outside, 'door')?.open)
  const room = (await me(caro)).channels.find((c: Channel) => c.id === secret)!
  assert.equal(room.guest, true)
  enter(outside, secret)
  await until(() => last(inside, 'presence')?.voice[caroId] === secret && last(outside, 'presence')?.voice[betoId] === secret)
  assert.ok((await api.call(caro, 'POST', `/api/voice/${secret}/token`)).data.token)

  // In the call, and nothing else.
  const said = (await api.call(beto, 'POST', `/api/channels/${secret}/messages`, { text: 'solo para el equipo' })).data
  for (const [method, path, body] of [['GET', `/channels/${secret}/messages`], ['POST', `/channels/${secret}/messages`, { text: 'x' }], ['PUT', `/messages/${said.id}/reactions`, { emoji: '👍', on: true }],
    ['GET', `/channels/${secret}/board`], ['POST', `/voice/${secret}/transcript`], ['GET', `/voice/${secret}/transcript/${crypto.randomUUID()}`], ['POST', `/voice/${secret}/door`, { user: betoId, open: true }],
    ['PATCH', `/channels/${secret}`, { name: 'x' }]] as const) {
    const { status } = await api.call(caro, method, '/api' + path, body)
    assert.ok(status === 404 || status === 403, `${method} ${path}: ${status}`)
  }
  assert.equal((await talk(caro, { how: 'invite', to: (await me(ana)).user.id, text: 'ven' })).status, 409) // A guest brings nobody.
  assert.ok(!outside.events.some((e) => e.t === 'message'))

  enter(outside, null)
  await until(() => !last(outside, 'channels').channels.some((c: Channel) => c.id === secret))
  assert.equal((await api.call(caro, 'POST', `/api/voice/${secret}/token`)).status, 404)
  enter(outside, secret)
  await new Promise((r) => setTimeout(r, 50))
  assert.ok(!(caroId in last(inside, 'presence').voice))
  inside.close(); outside.close()
})

test('bringing someone to your room opens it for them', async () => {
  const [inside, free] = [await api.socket(beto), await api.socket(caro)]
  assert.equal((await talk(beto, { how: 'invite', to: caroId, text: 'Ven' })).status, 409)
  enter(inside, secret)
  await until(() => last(inside, 'presence')?.voice[betoId] === secret)
  assert.equal((await talk(beto, { how: 'invite', to: caroId, text: 'Ven a verlo' })).status, 201)
  await until(() => free.events.some((e) => e.t === 'request' && e.how === 'invite' && e.channelId === secret))
  assert.ok((await me(caro)).channels.some((c) => c.id === secret && c.guest))
  await until(() => !last(free, 'channels').channels.some((c: Channel) => c.id === secret)) // They didn't come.
  inside.close(); free.close()
})
