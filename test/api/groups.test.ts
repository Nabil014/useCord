// Private groups: who gets in, what each one may change, and that nobody else finds out.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type { Channel, Me } from '../../shared/schema.ts'
import { startApi, until, type Api } from '../support/api.ts'

let api: Api, admin: string, ana: string, beto: string, caro: string, dani: string
const ids: Record<string, string> = {}

const me = async (cookie: string): Promise<Me> => (await api.call(cookie, 'GET', '/api/me')).data
const groups = async (cookie: string) => (await me(cookie)).channels.filter((c: Channel) => c.group)
const make = (cookie: string, people: string[], more = {}) => api.call(cookie, 'POST', '/api/groups', { people: people.map((n) => ids[n]), ...more })
const say = (cookie: string, id: string, text: string) => api.call(cookie, 'POST', `/api/channels/${id}/messages`, { text })

before(async () => {
  api = await startApi()
  admin = api.admin
  ana = await api.join('Eli')
  beto = await api.join('Beto')
  caro = await api.join('Caro')
  dani = await api.join('Dani')
  for (const [name, cookie] of Object.entries({ ana, beto, caro, dani })) ids[name] = (await me(cookie)).user.id
})
after(() => api.close())

test('a group needs two other people, who must be in the team', async () => {
  assert.equal((await make(ana, ['beto'])).status, 400)
  assert.equal((await make(ana, ['ana', 'beto'])).status, 400)
  assert.equal((await api.call(ana, 'POST', '/api/groups', { people: [ids.beto, crypto.randomUUID()] })).status, 404)
})

test('only its people see a group, not even administrators', async () => {
  const made = await make(ana, ['beto', 'caro'])
  assert.equal(made.status, 201)
  const id = made.data.id
  assert.equal(made.data.name, 'Beto, Caro')
  assert.deepEqual(made.data.group, { title: '', people: [ids.beto, ids.caro], owner: ids.ana, max: 0 })
  assert.equal((await groups(beto))[0]!.name, 'Eli, Caro')
  const sent = (await say(ana, id, 'solo nosotros')).data
  for (const cookie of [admin, dani]) {
    assert.deepEqual(await groups(cookie), [])
    for (const [method, path, body] of [
      ['GET', `/api/channels/${id}/messages`], ['POST', `/api/channels/${id}/messages`, { text: 'me cuelo' }],
      ['GET', `/api/channels/${id}/pins`], ['DELETE', `/api/messages/${sent.id}`], ['DELETE', `/api/channels/${id}`],
      ['PATCH', `/api/channels/${id}`, { name: 'mio' }], ['PATCH', `/api/groups/${id}`, { name: 'mio' }],
      ['POST', `/api/groups/${id}/people`, { people: [ids.dani] }], ['DELETE', `/api/groups/${id}/people/me`],
    ] as const) {
      const { status } = await api.call(cookie, method, path, body)
      assert.ok(status === 404 || (status === 403 && cookie === dani && path === `/api/channels/${id}`), `${method} ${path} ${status}`)
    }
  }
  assert.deepEqual((await api.call(admin, 'GET', '/api/search?q=nosotros')).data, [])
})

test('a group has no calls, and the two-person conversation stays apart', async () => {
  const id = (await groups(ana))[0]!.id
  assert.equal((await api.call(ana, 'POST', `/api/voice/${id}/token`)).status, 404)
  const talk = (await api.call(ana, 'POST', `/api/direct/${ids.beto}`)).data
  assert.notEqual(talk.id, id)
  assert.equal(talk.peer, ids.beto)
  assert.equal(talk.group, undefined)
  assert.equal((await api.call(ana, 'DELETE', `/api/groups/${talk.id}/people/me`)).status, 404)
})

test('anyone in it names it and adds people, who see what was said before', async () => {
  const id = (await groups(ana))[0]!.id
  assert.equal((await api.call(caro, 'PATCH', `/api/groups/${id}`, { name: 'Viaje' })).data.name, 'Viaje')
  const theirs = await api.socket(dani)
  assert.equal((await api.call(beto, 'POST', `/api/groups/${id}/people`, { people: [ids.dani] })).status, 200)
  await until(() => theirs.events.some((e) => e.t === 'channels' && e.channels.some((c: Channel) => c.id === id)))
  assert.deepEqual((await api.call(dani, 'GET', `/api/channels/${id}/messages`)).data.map((m: { text: string }) => m.text), ['solo nosotros'])
  assert.equal((await me(dani)).unread[id], undefined) // None of it counts as new.
  theirs.close()
})

test('only the owner sets the limit, and it holds', async () => {
  const id = (await groups(ana))[0]!.id // Eli, Beto, Caro and Dani.
  const limit = (cookie: string, max: number) => api.call(cookie, 'PATCH', `/api/groups/${id}`, { max })
  assert.equal((await limit(beto, 5)).status, 403)
  assert.equal((await limit(ana, 3)).status, 400) // There are four already.
  assert.equal((await limit(ana, 4)).status, 200)
  const other = (await me(admin)).user.id
  const full = await api.call(beto, 'POST', `/api/groups/${id}/people`, { people: [other] })
  assert.equal(full.status, 400)
  assert.match(full.data.error, /hasta 4 personas/)
  assert.equal((await make(ana, ['beto', 'caro'], { max: 2 })).status, 400)
  assert.equal((await limit(ana, 0)).status, 200)
})

test('leaving passes the group on, and the last one out deletes it', async () => {
  const id = (await groups(ana))[0]!.id
  const leave = (cookie: string) => api.call(cookie, 'DELETE', `/api/groups/${id}/people/me`)
  assert.equal((await leave(ana)).status, 200)
  assert.equal((await api.call(ana, 'GET', `/api/channels/${id}/messages`)).status, 404)
  assert.equal((await groups(beto)).find((c) => c.id === id)!.group!.owner, ids.beto)
  for (const cookie of [beto, caro]) await leave(cookie)
  assert.equal((await say(dani, id, 'sigo aquí')).status, 201) // Alone, but it's still a group.
  await leave(dani)
  assert.equal((await api.call(dani, 'GET', `/api/channels/${id}/messages`)).status, 404)
})

test('someone removed from the team stops counting in their groups', async () => {
  const id = (await make(beto, ['caro', 'dani'])).data.id
  assert.equal((await api.call(admin, 'DELETE', `/api/members/${ids.beto}`)).status, 200)
  const seen = (await groups(caro)).find((c) => c.id === id)!
  assert.equal(seen.name, 'Dani')
  assert.equal(seen.group!.owner, ids.caro)
})
