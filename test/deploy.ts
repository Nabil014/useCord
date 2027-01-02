// The production files, run for real in Docker: HTTPS, a call through TURN, backup and restore,
// and an alert. Needs Docker, Google Chrome and free ports 443 (tcp and udp) and 8443.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { request } from 'node:https'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { connect } from 'node:tls'
import { promisify } from 'node:util'
import { randomBytes } from 'node:crypto'
import { chromium, type Page } from 'playwright-core'
import { playing, step, toGeneral } from './support/browser.ts'

const run = promisify(execFile)
const alerts: string[] = []
const hook = createServer((req, res) => {
  let body = ''
  req.on('data', (d) => { body += d }).on('end', () => { alerts.push(JSON.parse(body).text); res.end() })
})
await new Promise<void>((r) => hook.listen(0, r))

const dir = await mkdtemp(join(tmpdir(), 'usecord-deploy-'))
const envFile = join(dir, 'env')
await writeFile(envFile, `DOMAIN=chat.localhost
TURN_DOMAIN=turn.localhost
PUBLIC_PORT_SUFFIX=:8443
LIVEKIT_API_KEY=APItest
LIVEKIT_API_SECRET=${randomBytes(32).toString('hex')}
TLS_DIRECTIVE=tls internal
CERT_ISSUER=local
USE_EXTERNAL_IP=false
LOOPBACK_CANDIDATE=true
LIVEKIT_EXTRA_ARGS=--node-ip=127.0.0.1
RTC_TCP_PORT=17881
RTC_PORT_START=41000
RTC_PORT_END=41020
TURN_ALLOW_CIDRS="127.0.0.0/8"
MONITOR_SECONDS=3
ALERT_WEBHOOK=http://host.docker.internal:${(hook.address() as AddressInfo).port}/
`)
const compose = async (...args: string[]) => {
  const { stdout, stderr } = await run('docker', ['compose', '-p', 'usecord-test', '-f', 'compose.prod.yml', '-f', 'compose.test.yml',
    '--env-file', envFile, ...args], { maxBuffer: 50 * 1024 * 1024 })
  return stdout + stderr
}
const until = async (what: string, check: () => Promise<boolean> | boolean, seconds = 60) => {
  for (const end = Date.now() + seconds * 1000; Date.now() < end;) {
    if (await Promise.resolve(check()).catch(() => false)) return
    await new Promise((r) => setTimeout(r, 500))
  }
  assert.fail(`no llegó: ${what}`)
}
const healthy = () => new Promise<boolean>((done) => {
  const req = request({ host: '127.0.0.1', port: 8443, path: '/api/health', servername: 'chat.localhost',
    headers: { host: 'chat.localhost:8443' }, rejectUnauthorized: false }, (res) => { res.resume(); done(res.statusCode === 200) })
  req.on('error', () => done(false)).end()
})
const base = 'https://chat.localhost:8443'

const browser = await chromium.launch({ channel: 'chrome', args: [
  '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--ignore-certificate-errors',
  '--allow-loopback-in-peer-connection'] /* TURN is on 127.0.0.1 here */ })
try {
  await compose('down', '-v', '--remove-orphans')
  await compose('up', '-d', '--build')
  await until('la aplicación por HTTPS', healthy, 120)
  step('imagen construida y servicios en marcha detrás de HTTPS')

  const errors: string[] = []
  const person = async (name: string, invite: string, relay = false) => {
    const context = await browser.newContext({ ignoreHTTPSErrors: true, permissions: ['camera', 'microphone'] })
    await context.addInitScript((relay) => {
      const w = window as unknown as { pcs: RTCPeerConnection[] }
      w.pcs = []
      const PC = window.RTCPeerConnection
      // With relay, the only way to the server is TURN, as behind a strict company firewall.
      window.RTCPeerConnection = class extends PC {
        constructor(c?: RTCConfiguration) { super(relay ? { ...c, iceTransportPolicy: 'relay' } : c); w.pcs.push(this) }
        override setConfiguration(c?: RTCConfiguration) { super.setConfiguration(relay ? { ...c, iceTransportPolicy: 'relay' } : c) }
      }
    }, relay)
    const page = await context.newPage()
    page.setDefaultTimeout(30_000)
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`))
    await page.goto(`${base}/#invite=${invite}`)
    await page.getByLabel('Nombre').fill(name)
    await page.getByLabel('Correo electrónico').fill(crypto.randomUUID() + '@example.com')
    await page.getByLabel('Contraseña', { exact: true }).fill('contraseña-de-prueba')
    await page.getByRole('button', { name: 'Crear cuenta' }).click()
    if (name === 'Ana') await page.getByRole('button', { name: 'Ahora no' }).click()
    await toGeneral(page)
    return page
  }
  const invite = (await compose('logs', 'app')).match(/invitación: ([\w-]+)/)![1]!
  const ana = await person('Ana', invite)
  await ana.getByRole('button', { name: 'Invitar' }).click()
  const code = (await ana.getByLabel('Enlace de invitación').inputValue()).split('invite=')[1]!
  await ana.getByRole('button', { name: 'Copiar' }).evaluate((b) => b.closest('[data-slot=invite]')!.setAttribute('hidden', ''))
  const beto = await person('Beto', code, true)
  const write = async (page: Page, text: string) => {
    await page.getByLabel('Mensaje', { exact: true }).fill(text)
    await page.getByLabel('Mensaje', { exact: true }).press('Enter')
  }
  await write(ana, 'antes de la copia')
  await beto.getByText('antes de la copia').waitFor()
  await ana.locator('input[type=file]').setInputFiles({ name: 'notas.txt', mimeType: 'text/plain', buffer: Buffer.from('contenido') })
  await ana.getByRole('button', { name: 'Enviar', exact: true }).click()
  await beto.getByText('notas.txt').waitFor()
  step('cuentas, chat en vivo y archivos por HTTPS')

  for (const page of [ana, beto]) {
    await page.getByRole('button', { name: /Sala principal/ }).first().click()
    await page.getByRole('main').getByRole('button', { name: 'Silenciar' }).waitFor()
    await page.getByRole('main').getByRole('button', { name: 'Encender cámara' }).click()
    await page.getByRole('button', { name: 'Activar cámara' }).click()
  }
  for (const page of [ana, beto]) await playing(page, '.tile:nth-child(2) video, .tile:nth-child(3) video')
  const route = await beto.evaluate(async () => {
    const used = new Set<string>()
    for (const pc of (window as unknown as { pcs: RTCPeerConnection[] }).pcs) {
      const stats = [...(await pc.getStats() as unknown as Map<string, any>).values()]
      for (const pair of stats.filter((s) => s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded')) {
        const local = stats.find((s) => s.id === pair.localCandidateId)
        used.add(`${local.candidateType}/${local.relayProtocol ?? local.protocol}`)
      }
    }
    return [...used]
  })
  assert.deepEqual(route, ['relay/udp'])
  step('voz y cámara en los dos sentidos, con Beto pasando solo por TURN')

  for (const page of [ana, beto]) {
    await page.getByRole('main').getByRole('button', { name: 'Salir', exact: true }).click()
    await page.getByRole('navigation', { name: 'Canales' }).getByRole('button', { name: /general/ }).first().click()
  }

  // TURN over TLS shares port 443: by its name, a STUN binding request reaches LiveKit.
  // (A browser can't be tried here: it won't accept a locally made certificate for TURN.)
  const answer = await new Promise<Buffer>((done, fail) => {
    const socket = connect({ host: '127.0.0.1', port: 443, servername: 'turn.localhost', rejectUnauthorized: false }, () =>
      socket.write(Buffer.concat([Buffer.from('000100002112a442', 'hex'), randomBytes(12)])))
    socket.on('data', (d) => { done(d as Buffer); socket.end() }).on('error', fail).setTimeout(10_000, () => fail(new Error('TURN/TLS no responde')))
  })
  assert.equal(answer.readUInt16BE(0), 0x0101)
  step('TURN sobre TLS responde en el 443, junto a la web')

  const made = await compose('exec', '-T', 'backup', 'node', 'ops/backup.ts')
  const archive = made.match(/usecord-[\w-]+\.tar\.gz/)![0]
  assert.match(made, /2 cuentas, 2 mensajes, 1 archivos/)
  await write(ana, 'después de la copia')
  await assert.rejects(compose('exec', '-T', 'backup', 'node', 'ops/restore.ts', archive), /sigue en marcha/)
  step('copia de seguridad comprobada; no deja restaurar con el servidor en marcha')

  await compose('stop', 'app')
  await until('la alerta de caída', () => alerts.some((a) => a.includes('La aplicación falla')))
  step('alerta cuando la aplicación se cae')

  const restored = await compose('run', '--rm', '--no-deps', 'backup', 'node', 'ops/restore.ts', archive)
  assert.match(restored, /Restaurada: 2 cuentas/)
  await compose('up', '-d', 'app')
  await until('la aplicación otra vez', healthy)
  await until('el aviso de recuperación', () => alerts.some((a) => a.includes('La aplicación se ha recuperado')))
  await ana.reload()
  await ana.getByText('antes de la copia').waitFor()
  assert.equal(await ana.getByText('después de la copia').count(), 0)
  const [download] = await Promise.all([ana.waitForEvent('download'), ana.getByRole('link', { name: /notas\.txt/ }).click()])
  assert.equal(await readFile(await download.path(), 'utf8'), 'contenido')
  step('restauración: vuelve la copia, con su archivo y las mismas sesiones')
  assert.deepEqual(errors, [])

  // Behind haproxy and Caddy, from another address (inside the server) than the browsers'.
  const inside = async (code: string) => (await compose('exec', '-T', 'app', 'node', '-e', code)).trim()
  assert.equal(await inside(`require('node:http').get({ host: '127.0.0.1', port: 80, path: '/x', headers: { host: 'chat.localhost' } },
    (r) => { console.log(r.statusCode, r.headers.location); r.resume() })`), '308 https://chat.localhost/x')
  const tries = await ana.evaluate(async () => {
    const codes: number[] = []
    for (let i = 0; i < 21; i++) codes.push((await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status)
    return codes
  })
  assert.equal(tries.at(-1), 429)
  assert.equal(await inside(`require('node:https').request({ host: '127.0.0.1', port: 443, path: '/api/login', method: 'POST',
    servername: 'chat.localhost', rejectUnauthorized: false, headers: { host: 'chat.localhost', 'content-type': 'application/json' } },
    (r) => { console.log(r.statusCode); r.resume() }).end('{}')`), '400')
  step('HTTP redirige a HTTPS y el límite de intentos es por visitante')
} catch (error) {
  console.log((await compose('logs', '--tail', '25', 'app', 'livekit', 'caddy', 'monitor', 'backup')).slice(-6000))
  console.log('alertas:', alerts)
  throw error
} finally {
  await browser.close()
  if (!process.env.KEEP) await compose('down', '-v', '--remove-orphans')
  await rm(dir, { recursive: true, force: true })
  hook.close()
}
