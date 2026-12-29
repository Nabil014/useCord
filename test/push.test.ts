// Notices with the app closed: who gets them, on which devices, and what they say.
import assert from 'node:assert/strict'
import { createECDH, randomBytes } from 'node:crypto'
import { after, before, beforeEach, test } from 'node:test'
import { generateRequestDetails } from 'web-push'
import type { Notice } from '../server/push.ts'
import type { Channel, Me } from '../shared/schema.ts'
import { startApi, until, type Api } from './api-harness.ts'

let api: Api, ana: string, beto: string, caro: string, general: string
let sent: (Notice & { to: string; ttl: number })[] = []
let fail: number | null = null
const me = async (cookie: string): Promise<Me> => (await api.call(cookie, 'GET', '/api/me')).data
const say = async (cookie: string, channel: string, text: string) => {
  const res = await api.call(cookie, 'POST', `/api/channels/${channel}/messages`, { text })
  assert.equal(res.status, 201)
  return res.data
}
const fcm = (name: string) => 'https://fcm.googleapis.com/fcm/send/' + name
const p256dh = createECDH('prime256v1').generateKeys('base64url'), auth = randomBytes(16).toString('base64url')
const subscribe = (cookie: string, endpoint: string, preview = true) =>
  api.call(cookie, 'PUT', '/api/push', { endpoint, keys: { p256dh, auth }, preview })
const to = () => sent.map((s) => s.to.split('/').at(-1)).sort()

before(async () => {
  api = await startApi({ ringGraceMs: 800, sendPush: async (device, payload, options) => {
    generateRequestDetails(device, payload, options) // The library accepts the keys and really encrypts it.
    if (fail) throw Object.assign(new Error('no'), { statusCode: fail })
    sent.push({ ...JSON.parse(payload), to: device.endpoint, ttl: options.TTL })
  } })
  ana = api.admin
  beto = await api.join('Beto')
  caro = await api.join('Caro')
  general = (await me(ana)).channels.find((c) => c.type === 'text')!.id
  assert.equal((await subscribe(ana, fcm('ana'))).status, 200)
  assert.equal((await subscribe(beto, fcm('beto'))).status, 200)
  assert.equal((await subscribe(caro, fcm('caro'), false)).status, 200)
})
beforeEach(() => { sent = []; fail = null })
after(() => api.close())

test('only mentions and private messages, never your own', async () => {
  await say(ana, general, 'hola a nadie')
  assert.deepEqual(sent, [])
  await say(ana, general, 'hola @Beto')
  assert.deepEqual(sent, [{ title: 'Ana en #general', body: 'hola @Beto', tag: general, channel: general, to: fcm('beto'), ttl: 86400 }])
  sent = []
  await say(ana, general, 'reunión @todos')
  assert.deepEqual(to(), ['beto', 'caro'])
  assert.equal(sent.find((s) => s.to === fcm('caro'))!.body, 'Mensaje nuevo') // Asked not to show the text.
  sent = []
  const direct: Channel = (await api.call(ana, 'POST', '/api/direct/' + (await me(beto)).user.id)).data
  await say(ana, direct.id, '🦆'.repeat(200))
  assert.deepEqual(to(), ['beto'])
  assert.equal(sent[0]!.title, 'Ana')
  assert.equal(sent[0]!.body, '🦆'.repeat(140))
})

test('a mention in a private channel does not reach who cannot see it', async () => {
  const { id } = (await api.call(ana, 'POST', '/api/channels', { name: 'secreto', type: 'text', private: true })).data
  await say(ana, id, 'hola @Beto y @todos')
  assert.deepEqual(sent, [])
})

test('«No molestar» silences them', async () => {
  const set = (availability: string) => api.call(beto, 'PATCH', '/api/me', { name: 'Beto', status: '', availability })
  assert.equal((await set('dnd')).status, 200)
  await say(ana, general, '@Beto')
  assert.deepEqual(sent, [])
  await set('available')
  await say(ana, general, '@Beto')
  assert.deepEqual(to(), ['beto'])
})

test('a device with the page on screen shows its own; the others still get it', async () => {
  const { data } = await api.call(ana, 'POST', '/api/invites', { uses: 1 })
  const email = 'dora@example.com', password = 'password3'
  const laptop = (await api.call(null, 'POST', '/api/register', { email, name: 'Dora', password, invite: data.code })).cookie
  const phone = (await api.call(null, 'POST', '/api/login', { name: 'Dora', password })).cookie
  await subscribe(laptop, fcm('laptop'))
  await subscribe(phone, fcm('phone'))
  const ws = await api.socket(laptop)
  const visible = async (on: boolean) => {
    ws.send(JSON.stringify({ t: 'visible', visible: on }))
    ws.send(JSON.stringify({ t: 'voice', channelId: null })) // Its answer means the first one was read.
    const seen = ws.events.length
    await until(() => ws.events.length > seen)
  }
  await visible(true)
  await say(ana, general, '@Dora')
  assert.deepEqual(to(), ['phone'])
  sent = []
  await visible(false)
  await say(ana, general, '@Dora')
  assert.deepEqual(to(), ['laptop', 'phone'])
  sent = []
  ws.close()

  // Signing out ends them on that device only, and changing the password on all the others.
  await api.call(laptop, 'POST', '/api/logout')
  await say(ana, general, '@Dora')
  assert.deepEqual(to(), ['phone'])
  sent = []
  const again = (await api.call(null, 'POST', '/api/login', { name: 'Dora', password })).cookie
  assert.equal((await api.call(again, 'POST', '/api/me/password', { current: password, next: 'password4' })).status, 200)
  await say(ana, general, '@Dora')
  assert.deepEqual(sent, [])
})

test('one browser is one subscription, for whoever is signed in there', async () => {
  const eva = await api.join('Eva'), fede = await api.join('Fede')
  await subscribe(eva, fcm('shared'))
  await subscribe(fede, fcm('shared'))
  await say(ana, general, '@Eva')
  assert.deepEqual(sent, [])
  await say(ana, general, '@Fede')
  assert.deepEqual(to(), ['shared'])
  sent = []
  assert.equal((await api.call(fede, 'DELETE', '/api/push')).status, 200)
  await say(ana, general, '@Fede')
  assert.deepEqual(sent, [])
  await subscribe(fede, fcm('shared'))
  await api.call(ana, 'DELETE', '/api/members/' + (await me(fede)).user.id)
  await say(ana, general, '@Fede @todos')
  assert.ok(!to().includes('shared'))
})

test('a private call: rings once, and then says how it ended', async () => {
  const direct: Channel = (await api.call(ana, 'POST', '/api/direct/' + (await me(beto)).user.id)).data
  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))
  const connect = async (cookie: string, at: string | null = null) => {
    const ws = await api.socket(cookie)
    const go = async (channelId: string | null) => {
      ws.send(JSON.stringify({ t: 'voice', channelId }))
      const seen = ws.events.length
      await until(() => ws.events.length > seen)
    }
    await go(at)
    return { go, close: () => ws.close() }
  }
  const titles = () => sent.map((s) => s.title)
  let caller = await connect(ana)
  await caller.go(direct.id)
  await caller.go(direct.id) // Muting the microphone reports the room again.
  assert.deepEqual(sent, [{ title: 'Ana te está llamando', body: 'Pulsa para abrir la conversación.', tag: 'call' + direct.id, channel: direct.id, to: fcm('beto'), ttl: 30 }])
  // A short cut in the connection is the same call.
  caller.close()
  await pause(50)
  caller = await connect(ana, direct.id)
  await pause(1000)
  assert.equal(sent.length, 1)
  await caller.go(null)
  await until(() => sent.length === 2)
  assert.deepEqual(sent[1], { title: 'Llamada perdida de Ana', body: '', tag: 'call' + direct.id, channel: direct.id, quiet: true, to: fcm('beto'), ttl: 86400 })
  await pause(300)
  assert.equal(sent.length, 2)

  sent = []
  await caller.go(direct.id)
  const callee = await connect(beto)
  await callee.go(direct.id)
  assert.deepEqual(titles(), ['Ana te está llamando', 'Llamada contestada'])
  await caller.go(null)
  await caller.go(direct.id) // Back into a call that goes on.
  await callee.go(null)
  await caller.go(null)
  await pause(1000)
  assert.equal(sent.length, 2)

  // Group rooms don't ring, and «No molestar» is respected.
  sent = []
  await caller.go((await me(ana)).channels.find((c) => c.type === 'voice')!.id)
  await api.call(beto, 'PATCH', '/api/me', { name: 'Beto', status: '', availability: 'dnd' })
  await caller.go(direct.id)
  await caller.go(null)
  await pause(1000)
  assert.deepEqual(sent, [])
  await api.call(beto, 'PATCH', '/api/me', { name: 'Beto', status: '', availability: 'available' })
  caller.close()
  callee.close()
})

test('the trial notice, and a subscription that no longer exists', async () => {
  assert.equal((await api.call(beto, 'POST', '/api/push/test')).status, 200)
  assert.deepEqual(to(), ['beto'])
  fail = 500
  assert.equal((await api.call(beto, 'POST', '/api/push/test')).status, 502)
  fail = 410
  assert.equal((await api.call(beto, 'POST', '/api/push/test')).status, 502)
  fail = null
  assert.equal((await api.call(beto, 'POST', '/api/push/test')).status, 409) // Forgotten.
  await subscribe(beto, fcm('beto'))
})

test('needs an account, and the server only calls the known services', async () => {
  assert.equal((await api.call(null, 'GET', '/api/push')).status, 401)
  assert.equal((await api.call(null, 'PUT', '/api/push', {})).status, 401)
  for (const bad of ['http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://localhost:7880/x', 'https://fcm.googleapis.com:8443/x',
    'https://fcm.googleapis.com.evil.com/x', 'https://evilpush.apple.com.co/x', 'https://a@fcm.googleapis.com/x', 'https://evil.com/fcm.googleapis.com', 'x']) {
    assert.equal((await subscribe(beto, bad)).status, 400, bad)
  }
  for (const good of ['https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-am3p.notify.windows.com/w/?token=x', fcm('beto')]) {
    assert.equal((await subscribe(beto, good)).status, 200, good)
  }
})
