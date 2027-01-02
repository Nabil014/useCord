// What a team leader can do, and everything they must not be able to.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type { Channel, Me } from '../../shared/schema.ts'
import { startApi, type Api } from '../support/api.ts'

let api: Api, admin: string, leader: string, person: string
let adminId: string, leaderId: string, personId: string
let mine: string, other: string, position: string
let room: string, secondRoom: string, shared: string, foreign: string, open: string

const me = async (cookie: string): Promise<Me> => (await api.call(cookie, 'GET', '/api/me')).data
const channel = async (cookie: string, id: string): Promise<Channel | undefined> => (await me(cookie)).channels.find((c) => c.id === id)
const status = async (cookie: string, method: string, path: string, body?: unknown) => (await api.call(cookie, method, path, body)).status
const make = async (name: string, type: string, teams: string[] | null) =>
  (await api.call(admin, 'POST', '/api/channels', { name, type, private: !!teams, roles: teams ?? [] })).data.id as string

before(async () => {
  api = await startApi()
  admin = api.admin
  leader = await api.join('Lara')
  person = await api.join('Pablo')
  ;[adminId, leaderId, personId] = [(await me(admin)).user.id, (await me(leader)).user.id, (await me(person)).user.id]
  mine = (await api.call(admin, 'POST', '/api/roles', { name: 'Playadito' })).data.id
  other = (await api.call(admin, 'POST', '/api/roles', { name: 'Otro equipo' })).data.id
  position = (await api.call(admin, 'POST', '/api/positions', { name: 'Team Leader', manages: true })).data.id
  await api.call(admin, 'PUT', `/api/members/${leaderId}/roles`, { roles: [mine], positions: { [mine]: position } })
  room = await make('Sala Playadito', 'voice', [mine])
  secondRoom = await make('Sala chica', 'voice', [mine])
  shared = await make('Compartida', 'voice', [mine, other])
  foreign = await make('Ajena', 'voice', [other])
  open = await make('Abierta', 'voice', null)
})
after(() => api.close())

test('the role shows next to the person, and marks what they manage', async () => {
  const lara = (await me(person)).members.find((m) => m.id === leaderId)!
  assert.deepEqual(lara.positions, { [mine]: position })
  assert.equal((await channel(leader, room))!.manage, true)
  assert.equal((await channel(leader, shared))!.manage, undefined) // Another team is in it too.
  assert.equal((await channel(leader, open))!.manage, undefined)
  assert.equal((await channel(person, room)), undefined)
})

test('only administrators define roles and hand them out', async () => {
  for (const cookie of [leader, person]) {
    assert.equal(await status(cookie, 'POST', '/api/positions', { name: 'Jefe', manages: true }), 403)
    assert.equal(await status(cookie, 'PATCH', `/api/positions/${position}`, { manages: false }), 403)
    assert.equal(await status(cookie, 'DELETE', `/api/positions/${position}`), 403)
    assert.equal(await status(cookie, 'PUT', `/api/members/${personId}/roles`, { roles: [mine], positions: { [mine]: position } }), 403)
  }
})

test('a leader pins messages only where they manage', async () => {
  const say = async (id: string) => (await api.call(admin, 'POST', `/api/channels/${id}/messages`, { text: 'aviso' })).data.id
  const [own, everyone] = [await say(await make('avisos', 'text', [mine])), await say(open)]
  assert.equal(await status(leader, 'PUT', `/api/messages/${own}/pin`), 200)
  assert.equal(await status(leader, 'PUT', `/api/messages/${everyone}/pin`), 403)
})

test('a leader adds and removes people in their team only', async () => {
  assert.equal(await status(person, 'PUT', `/api/roles/${mine}/members/${personId}`), 403)
  assert.equal(await status(leader, 'PUT', `/api/roles/${other}/members/${personId}`), 403)
  assert.equal(await status(leader, 'PUT', `/api/roles/${other}/members/${leaderId}`), 403)
  assert.equal(await status(leader, 'PUT', `/api/roles/${mine}/members/${personId}`), 200)
  assert.ok(await channel(person, room))
  assert.equal(await status(leader, 'DELETE', `/api/roles/${mine}/members/${personId}`), 200)
  assert.equal(await channel(person, room), undefined)
  assert.equal(await status(leader, 'DELETE', `/api/roles/${mine}/members/${leaderId}`), 403) // A leader, even oneself.
})

test('a leader creates and edits private channels of their team, and nothing else', async () => {
  const create = (body: object) => status(leader, 'POST', '/api/channels', { name: 'nuevo', type: 'text', ...body })
  assert.equal(await create({ private: false }), 403)
  assert.equal(await create({ private: true, roles: [] }), 403)
  assert.equal(await create({ private: true, roles: [other] }), 403)
  assert.equal(await create({ private: true, roles: [mine, other] }), 403)
  assert.equal(await create({ private: true, roles: [mine] }), 201)
  assert.equal(await status(leader, 'PATCH', `/api/channels/${room}`, { name: 'Sala del equipo', maxScreens: 2 }), 200)
  assert.equal(await status(leader, 'PATCH', `/api/channels/${room}`, { private: false }), 403)
  assert.equal(await status(leader, 'PATCH', `/api/channels/${room}`, { roles: [] }), 403)
  assert.equal(await status(leader, 'PATCH', `/api/channels/${room}`, { roles: [mine, other] }), 403)
  assert.equal(await status(leader, 'PATCH', `/api/channels/${shared}`, { name: 'mía' }), 403)
  assert.equal(await status(leader, 'PATCH', `/api/channels/${open}`, { private: true, roles: [mine] }), 403)
  assert.equal(await status(leader, 'PATCH', `/api/channels/${foreign}`, { name: 'x' }), 404) // Can't even see it.
  assert.equal(await status(leader, 'DELETE', `/api/channels/${room}`), 403)
  assert.equal(await status(leader, 'PUT', '/api/layout', { categories: [], channels: [] }), 403)
  assert.equal(await status(leader, 'POST', '/api/categories', { name: 'x' }), 403)
  assert.equal(await status(leader, 'DELETE', `/api/members/${personId}`), 403)
  assert.equal(await status(leader, 'POST', `/api/members/${personId}/reset`), 403)
  assert.equal(await status(leader, 'GET', '/api/audit'), 403)
})

test('a leader moderates only the rooms of their team, and never an administrator', async () => {
  const mute = (cookie: string, where: string, who: string) => status(cookie, 'POST', `/api/voice/${where}/participants/${who}/mute`)
  // 404 is "not in the room": the permission check let it through. There is no LiveKit here.
  assert.equal(await mute(leader, room, personId), 404)
  assert.equal(await mute(leader, room, adminId), 403)
  assert.equal(await mute(leader, shared, personId), 403)
  assert.equal(await mute(leader, open, personId), 403)
  assert.equal(await mute(leader, foreign, personId), 404)
  assert.equal(await mute(person, open, leaderId), 403)
  assert.equal(await status(person, 'DELETE', `/api/voice/${open}/participants/${leaderId}`), 403)
  assert.ok(secondRoom)
})

test('the powers go away with the role', async () => {
  await api.call(admin, 'PATCH', `/api/positions/${position}`, { manages: false })
  assert.equal((await channel(leader, room))!.manage, undefined)
  assert.equal(await status(leader, 'PUT', `/api/roles/${mine}/members/${personId}`), 403)
  await api.call(admin, 'PATCH', `/api/positions/${position}`, { manages: true })
  // Saving someone's teams without saying anything about roles keeps the ones they had.
  await api.call(admin, 'PUT', `/api/members/${leaderId}/roles`, { roles: [mine, other] })
  assert.deepEqual((await me(admin)).members.find((m) => m.id === leaderId)!.positions, { [mine]: position })
  assert.equal(await status(leader, 'PUT', `/api/roles/${other}/members/${personId}`), 403) // Member, not leader.
  await api.call(admin, 'DELETE', `/api/positions/${position}`)
  assert.equal((await channel(leader, room))!.manage, undefined)
  const log = (await api.call(admin, 'GET', '/api/audit')).data as { actor: string; action: string }[]
  assert.ok(log.some((e) => e.actor === 'Lara' && e.action === 'Añadió a un equipo'))
})
