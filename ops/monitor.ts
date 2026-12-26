// Watches the server and posts to a webhook when something breaks, and again when it recovers.
// It runs on the same machine, so add an outside check of https://DOMINIO/api/health too.
import { existsSync, readdirSync, readFileSync, statfsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { connect } from 'node:tls'

const env = process.env
const domain = env.DOMAIN ?? ''
const turnDomain = env.TURN_DOMAIN ?? ''
const webhook = env.ALERT_WEBHOOK ?? ''
const everySeconds = Number(env.MONITOR_SECONDS) || 60
const diskLimit = Number(env.DISK_ALERT_PERCENT) || 80
const mbpsLimit = Number(env.BANDWIDTH_ALERT_MBPS) || 700
const DAY = 86_400_000

const answers = async (url: string) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) })
  if (!res.ok) throw new Error(`respondió ${res.status}`)
}
/** Days left on the certificate a port is actually serving. */
const certificateDays = (port: number, name: string) => new Promise<number>((done, fail) => {
  // The expiry is what matters here; who signed it is checked by the browsers and the outside check.
  const socket = connect({ host: '127.0.0.1', port, servername: name, rejectUnauthorized: false, timeout: 5000 }, () => {
    const until = socket.getPeerCertificate().valid_to
    socket.end()
    done((Date.parse(until) - Date.now()) / DAY)
  })
  socket.on('error', fail).on('timeout', () => { socket.destroy(); fail(new Error('no responde')) })
})

/** Bytes sent by the real network cards since boot. The busiest direction of a video server. */
function sent() {
  if (!existsSync('/proc/net/dev')) return null
  return readFileSync('/proc/net/dev', 'utf8').split('\n').slice(2).reduce((total, line) => {
    const [name = '', counters = ''] = line.split(':')
    return /^\s*(lo|docker|br-|veth)/.test(name) || !counters ? total : total + Number(counters.trim().split(/\s+/)[8])
  }, 0)
}

let last = sent(), lastAt = Date.now()
const started = Date.now()
const checks: Record<string, () => Promise<void> | void> = {
  'La aplicación': () => answers('http://127.0.0.1:3000/api/health'),
  'LiveKit (voz y video)': () => answers('http://127.0.0.1:7880/'),
  'El certificado HTTPS': async () => {
    const days = await certificateDays(443, domain)
    if (days < 14) throw new Error(`caduca en ${Math.floor(days)} días`)
  },
  'El certificado de TURN': async () => {
    const days = await certificateDays(443, turnDomain)
    if (days < 14) throw new Error(`caduca en ${Math.floor(days)} días; reinicia livekit para que lea el renovado`)
  },
  'El disco': () => {
    for (const dir of ['data', 'backups']) {
      const s = statfsSync(dir)
      const used = 100 * (1 - s.bavail / s.blocks)
      if (used > diskLimit) throw new Error(`${dir}: lleno al ${Math.round(used)} %`)
    }
  },
  'El ancho de banda': () => {
    const now = sent(), at = Date.now()
    if (now === null || last === null) return
    const mbps = (now - last) * 8 / 1e6 / ((at - lastAt) / 1000)
    last = now; lastAt = at
    if (mbps > mbpsLimit) throw new Error(`saliendo ${Math.round(mbps)} Mbps (límite ${mbpsLimit})`)
  },
  'La copia de seguridad': () => {
    const times = readdirSync('backups').filter((f) => f.startsWith('usecord-')).map((f) => statSync(join('backups', f)).mtimeMs)
    const newest = Math.max(0, ...times)
    if (Date.now() - (newest || started) > 26 * 3_600_000) throw new Error('no hay ninguna de las últimas 26 horas')
  },
}

async function alert(text: string) {
  console.log(text)
  if (!webhook) return true
  try {
    // "text" is what Slack and Google Chat read; "content", what Discord reads.
    const body = webhook.includes('discord.com') ? { content: text } : { text }
    const res = await fetch(webhook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) })
    return res.ok
  } catch (error) {
    console.error('No se pudo enviar la alerta:', error instanceof Error ? error.message : error)
    return false
  }
}

if (!webhook) console.log('Sin ALERT_WEBHOOK: las alertas solo quedan en este registro.')
const failures = new Map<string, number>()
const warned = new Map<string, number>()
for (;;) {
  await sleep(everySeconds * 1000)
  for (const [name, check] of Object.entries(checks)) {
    try {
      await check()
      failures.delete(name)
      if (warned.has(name) && await alert(`✅ useCord (${domain}): ${name} se ha recuperado.`)) warned.delete(name)
    } catch (error) {
      const times = (failures.get(name) ?? 0) + 1
      failures.set(name, times)
      // Twice in a row, so a restart or a short peak doesn't ring; then every 6 hours.
      if (times < 2 || Date.now() - (warned.get(name) ?? 0) < 6 * 3_600_000) continue
      const why = error instanceof Error ? (error.cause as Error | undefined)?.message || error.message : String(error)
      if (await alert(`⚠️ useCord (${domain}): ${name} falla: ${why}`)) warned.set(name, Date.now())
    }
  }
}
