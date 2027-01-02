import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { WebSocket } from 'ws'
import type { Channel, User } from '../../shared/schema.ts'
import { createApp } from '../../server/app.ts'

let app: Awaited<ReturnType<typeof createApp>>
let base: string, dir: string, admin: string, member: string
const livekit = { url: 'ws://x', internalUrl: 'http://127.0.0.1:1', key: 'k', secret: 's'.repeat(32) }

async function call(cookie: string | null, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const raw = body instanceof Buffer
  const res = await fetch(base + path, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...(body && !raw ? { 'content-type': 'application/json' } : {}), ...headers },
    body: raw ? new Uint8Array(body as Buffer) : body ? JSON.stringify(body) : null,
  })
  const text = await res.text()
  // eslint-disable-next-line
  let data: any = text
  try { data = JSON.parse(text) } catch { /* a file */ }
  return { status: res.status, data, headers: res.headers, cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' }
}
type Socket = WebSocket & { events: any[] }
const socket = (cookie: string, origin = base) => new Promise<Socket>((done, fail) => {
  const ws = Object.assign(new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie }, origin }), { events: [] as any[] })
  ws.on('message', (d) => ws.events.push(JSON.parse(String(d))))
  ws.on('open', () => done(ws)).on('error', fail)
})
const until = async (check: () => unknown) => {
  for (let i = 0; i < 100; i++) { if (check()) return; await new Promise((r) => setTimeout(r, 10)) }
  assert.fail('timed out')
}

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'usecord-'))
  app = await createApp({ dataDir: dir, livekit, maxUpload: 1000 })
  await new Promise<void>((r) => app.server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`
  admin = (await call(null, 'POST', '/api/register', { email: crypto.randomUUID() + '@example.com', name: 'Ana', password: 'password1', invite: app.firstInvite! })).cookie
  const { data } = await call(admin, 'POST', '/api/invites', { uses: 1 })
  member = (await call(null, 'POST', '/api/register', { email: crypto.randomUUID() + '@example.com', name: 'Beto', password: 'password2', invite: data.code })).cookie
  assert.equal((await call(null, 'POST', '/api/register', { email: crypto.randomUUID() + '@example.com', name: 'Caro', password: 'password3', invite: data.code })).status, 403)
})
after(async () => { await app.close(); await rm(dir, { recursive: true }) })

test('health check answers without a session and says nothing else', async () => {
  const res = await fetch(base + '/api/health')
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { ok: true })
})

test('accounts and permissions', async () => {
  assert.equal((await call(null, 'GET', '/api/me')).status, 401)
  assert.equal((await call(null, 'POST', '/api/login', { name: 'beto', password: 'nope' })).status, 401)
  assert.equal((await call(null, 'POST', '/api/login', { name: 'beto', password: 'password2' })).status, 200)
  assert.equal((await call(admin, 'GET', '/api/me')).data.user.admin, 1)
  assert.equal((await call(member, 'POST', '/api/invites', {})).status, 403)
  assert.equal((await call(member, 'POST', '/api/channels', { name: 'x', type: 'text' })).status, 403)
})

test('an invitation says who invites, and only while it works', async () => {
  const { code } = (await call(admin, 'POST', '/api/invites', { uses: 1 })).data
  assert.deepEqual((await call(null, 'GET', '/api/invites/' + code)).data, { server: 'useCord', by: 'Ana', first: false })
  assert.equal((await call(null, 'GET', '/api/invites/' + app.firstInvite)).status, 404) // Already used.
  assert.equal((await call(null, 'GET', '/api/invites/no-existe')).status, 404)
})

test('opening the office adds its teams and rooms once, and only an administrator can', async () => {
  const office = { name: 'Brisa', teams: ['Diseño', 'diseño', 'Ventas'] }
  assert.equal((await call(null, 'POST', '/api/office', office)).status, 401)
  assert.equal((await call(member, 'POST', '/api/office', office)).status, 403)
  assert.equal((await call(admin, 'POST', '/api/office', { name: '' })).status, 400)
  for (let i = 0; i < 2; i++) assert.equal((await call(admin, 'POST', '/api/office', office)).status, 200)
  const { channels, roles, server } = (await call(member, 'GET', '/api/me')).data
  assert.equal(server.name, 'Brisa')
  assert.deepEqual(roles.map((r: { name: string }) => r.name).sort(), ['Diseño', 'Ventas'])
  assert.deepEqual(channels.filter((c: Channel) => ['Anuncios', 'Diseño', 'diseño', 'Ventas'].includes(c.name)).map((c: Channel) => [c.name, c.type]), [['Anuncios', 'text'], ['Diseño', 'voice'], ['Ventas', 'voice']])
  await call(admin, 'PATCH', '/api/server', { name: 'useCord' })
})

test('chat, live events and presence', async () => {
  const { channels } = (await call(member, 'GET', '/api/me')).data
  const text = channels.find((c: Channel) => c.type === 'text'), voice = channels.find((c: Channel) => c.type === 'voice')
  const ws = await socket(member)
  await assert.rejects(socket(member, 'https://evil.example'))
  await assert.rejects(socket('sid=nope'))
  const sent = await call(admin, 'POST', `/api/channels/${text.id}/messages`, { text: 'hola' })
  await until(() => ws.events.some((e) => e.t === 'message' && e.message.text === 'hola'))
  assert.equal((await call(member, 'DELETE', `/api/messages/${sent.data.id}`)).status, 403)
  assert.equal((await call(admin, 'DELETE', `/api/messages/${sent.data.id}`)).status, 200)
  ws.send(JSON.stringify({ t: 'voice', channelId: voice.id }))
  await until(() => ws.events.some((e) => e.t === 'presence' && Object.values(e.voice).includes(voice.id)))
  assert.equal((await call(member, 'POST', `/api/voice/${text.id}/token`)).status, 404)
  assert.ok((await call(member, 'POST', `/api/voice/${voice.id}/token`)).data.token)
  ws.close()
})

test('files: limit, safe types, one message each', async () => {
  const text = (await call(member, 'GET', '/api/me')).data.channels.find((c: Channel) => c.type === 'text')
  assert.equal((await call(member, 'POST', '/api/files?name=a', Buffer.alloc(1001))).status, 413)
  const html = await call(member, 'POST', '/api/files?name=..%2Fa.html', Buffer.from('<script>'), { 'content-type': 'text/html' })
  assert.equal(html.data.name, '.._a.html')
  assert.equal((await call(admin, 'GET', `/api/files/${html.data.id}`)).status, 404)
  const got = await call(member, 'GET', `/api/files/${html.data.id}`)
  assert.match(got.headers.get('content-disposition')!, /^attachment/)
  assert.equal(got.headers.get('content-type'), 'application/octet-stream')
  assert.equal((await call(null, 'GET', `/api/files/${html.data.id}`)).status, 401)
  const post = (who: string) => call(who, 'POST', `/api/channels/${text.id}/messages`, { fileIds: [html.data.id] })
  assert.equal((await post(admin)).status, 400)
  const sent = await post(member)
  assert.equal(sent.status, 201)
  assert.equal((await post(member)).status, 400)
  assert.equal((await call(member, 'DELETE', `/api/messages/${sent.data.id}`)).status, 200)
  assert.equal((await call(member, 'GET', `/api/files/${html.data.id}`)).status, 404)
})

test('removing a member ends their access at once', async () => {
  const ws = await socket(member)
  const closed = new Promise<number>((r) => ws.on('close', r))
  const { members } = (await call(admin, 'GET', '/api/me')).data
  await call(admin, 'DELETE', `/api/members/${members.find((m: User) => m.name === 'Beto').id}`)
  assert.equal(await closed, 4001)
  assert.equal((await call(member, 'GET', '/api/me')).status, 401)
  assert.equal((await call(null, 'POST', '/api/login', { name: 'Beto', password: 'password2' })).status, 401)
})

test('invalid input is rejected with a clear message', async () => {
  const bad = async (path: string, body: unknown) => (await call(admin, 'POST', path, body))
  const name = await bad('/api/channels', { name: '', type: 'text' })
  assert.deepEqual([name.status, name.data.error], [400, 'El nombre debe tener entre 1 y 40 caracteres.'])
  assert.equal((await bad('/api/channels', { name: 'x', type: 'video' })).status, 400)
  assert.equal((await bad('/api/channels', undefined)).status, 400)
  assert.equal((await bad('/api/invites', { uses: 1000 })).status, 400)
  assert.equal((await call(admin, 'GET', '/api/channels/no-es-un-id/messages')).status, 400)
  assert.equal((await call(admin, 'DELETE', '/api/messages/abc')).status, 400)
  assert.equal((await call(null, 'POST', '/api/login', { name: 5 })).status, 400)
})
