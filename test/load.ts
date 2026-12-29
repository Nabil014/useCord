// Capacity and quality measurements. Needs `npm run livekit` (and Docker for crowd and screens).
//   npm run test:load -- crowd     100 people with cameras in one room
//   npm run test:load -- quality   what a screen share really sends and receives
//   npm run test:load -- screens   1 and 3 screens watched by 20, 50 and 96 people
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import { playing, shots, start, step } from './harness.ts'

const what = process.argv[2] ?? 'crowd'
assert.ok(['crowd', 'quality', 'screens'].includes(what), 'usa: crowd, quality o screens')
const SERVER = 'usecord-livekit-1'
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const t = await start(['--auto-select-tab-capture-source-by-title=PELICULA', '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  ...(process.env.GPU ? ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-accelerated-video-encode'] : [])])

// ---- simulated people, from LiveKit's own load tester, in the server's network ----
let boxes = 0
function crowd(room: string, args: string[]) {
  const name = `usecord-load-${process.pid}-${boxes++}`
  spawn('docker', ['run', '--rm', '--name', name, '--network', `container:${SERVER}`, '-e', 'LIVEKIT_API_KEY', '-e', 'LIVEKIT_API_SECRET',
    '-e', 'LIVEKIT_URL=ws://127.0.0.1:7880', '-e', 'LIVEKIT_LEGACY_AUTH=1', 'livekit/livekit-cli:latest', 'perf', 'load-test', '--room', room, '--num-per-second', '20', '--duration', '90s', ...args],
  { stdio: ['ignore', 'ignore', 'inherit'] })
  return () => spawnSync('docker', ['rm', '-f', name], { stdio: 'ignore' })
}
/** Bytes sent in the server's network namespace: eth0 (to browsers) plus loopback, which the load testers
 *  share, so it includes what they upload. Their viewers don't ask for full quality: treat egress as a floor. */
const sent = () => execFileSync('docker', ['exec', SERVER, 'cat', '/proc/net/dev']).toString().split('\n')
  .filter((l) => /^\s*(lo|eth0):/.test(l)).reduce((n, l) => n + Number(l.split(':')[1]!.trim().split(/\s+/)[8]), 0)
async function serverLoad(seconds = 8) {
  const before = sent(), at = Date.now()
  await sleep(seconds * 1000)
  const mbps = ((sent() - before) * 8) / ((Date.now() - at) * 1000)
  const cpu = execFileSync('docker', ['stats', '--no-stream', '--format', '{{.CPUPerc}};{{.MemUsage}}', SERVER]).toString().trim()
  const [percent, memory] = cpu.split(';')
  return `servidor: ${Math.round(mbps)} Mbps de tráfico, CPU ${percent}, RAM ${memory!.split('/')[0]!.trim()}`
}

// ---- what the browser really encodes and decodes ----
async function video(page: Page, direction: 'outbound-rtp' | 'inbound-rtp', seconds = 4) {
  const read = () => page.evaluate(async (type) => {
    const out: { key: string; w: number; h: number; fps: number; bytes: number; at: number; codec: string; limit: string }[] = []
    for (const pc of (window as unknown as { pcs: RTCPeerConnection[] }).pcs) {
      for (const s of (await pc.getStats()).values()) {
        if (s.type !== type || s.kind !== 'video') continue
        out.push({ key: s.id, w: s.frameWidth ?? 0, h: s.frameHeight ?? 0, fps: s.framesPerSecond ?? 0, bytes: s.bytesSent ?? s.bytesReceived,
          at: s.timestamp, codec: s.encoderImplementation ?? s.decoderImplementation ?? '?', limit: s.qualityLimitationReason ?? '' })
      }
    }
    return out
  }, direction)
  const first = await read()
  await sleep(seconds * 1000)
  return (await read()).map((s) => {
    const old = first.find((o) => o.key === s.key)
    return { ...s, mbps: old ? ((s.bytes - old.bytes) * 8) / ((s.at - old.at) * 1000) : 0 }
  }).filter((s) => s.mbps > 0.01)
}
const show = (list: Awaited<ReturnType<typeof video>>) => list.map((s) =>
  `${s.w}×${s.h} ${Math.round(s.fps)} fps ${s.mbps.toFixed(1)} Mbps [${s.codec}]${s.limit && s.limit !== 'none' ? ` limitado por ${s.limit}` : ''}`).join('  |  ')

/** A tab to be shared. `noise` is the worst case for the encoder: nothing repeats between frames. */
async function share(person: Page, preset: string, noise: boolean) {
  const film = await person.context().newPage()
  await film.setViewportSize({ width: 2560, height: 1440 })
  await film.setContent(`<title>PELICULA</title><style>body{margin:0;overflow:hidden}</style><canvas width=2560 height=1440></canvas><script>
    const c=document.querySelector('canvas').getContext('2d');let n=0;(function f(){n++;
    ${noise ? `for(let i=0;i<3600;i++){c.fillStyle='hsl('+Math.random()*360+' 70% 50%)';c.fillRect((i%80)*32,(i/80|0)*32,32,32)}`
    : `c.fillStyle='#123';c.fillRect(0,0,2560,1440);for(let i=0;i<8;i++){c.fillStyle='hsl('+i*45+' 70% 50%)';c.fillRect((n*9+i*330)%2560,i*180,300,150)}`}
    c.fillStyle='#fff';c.font='200px sans-serif';c.fillText(n,900,760);requestAnimationFrame(f)})()</script>`)
  await person.bringToFront()
  await person.getByRole('main').getByRole('button', { name: 'Resolución de la pantalla compartida' }).click()
  await person.locator(`main .share button[value="${preset}"]`).click()
  await person.getByRole('main').getByRole('button', { name: 'Compartir pantalla' }).click()
  await person.getByRole('main').getByRole('button', { name: 'Dejar de compartir' }).waitFor()
  await film.bringToFront()
  return async () => {
    await person.bringToFront()
    await person.getByRole('main').getByRole('button', { name: 'Dejar de compartir' }).click()
    await film.close()
  }
}

const stops: (() => void)[] = []
try {
  const ana = await t.person('Ana', t.app.firstInvite!, ...(what === 'quality' ? [2560, 1440] as const : [1440, 900] as const))
  const code = await t.invite(ana)
  const beto = await t.person('Beto', code)
  const room = await t.roomId(ana)
  for (const p of [ana, beto]) await t.join(p)

  if (what === 'crowd') {
    for (const p of [ana, beto]) {
      await p.getByRole('main').getByRole('button', { name: 'Encender cámara' }).click()
      await p.getByRole('button', { name: 'Activar cámara' }).click()
    }
    stops.push(crowd(room, ['--video-publishers', '98']))
    await ana.getByText('100 en la sala').waitFor({ timeout: 45_000 })
    const full = () => ana.waitForFunction(() => {
      const v = [...document.querySelectorAll<HTMLVideoElement>('.tile video')]
      return v.length === 16 && v.every((e) => e.videoWidth > 0 && !e.paused)
    }, null, { timeout: 30_000 })
    await full()
    step('100 personas en la sala; la primera página muestra 16 cámaras')
    console.log('    ' + await serverLoad())
    const incoming = await video(ana, 'inbound-rtp')
    console.log(`    el navegador recibe ${incoming.length} cámaras, ${incoming.reduce((n, s) => n + s.mbps, 0).toFixed(1)} Mbps en total`)
    assert.ok(incoming.length <= 17, 'solo deben descargarse las cámaras visibles')
    if (shots) await ana.screenshot({ path: join(shots, 'crowd.png') })
    for (let i = 2; i <= 7; i++) {
      await ana.getByRole('button', { name: 'Siguiente' }).click()
      await ana.getByText(`${i} de 7`).waitFor()
      if (i === 2 || i === 7) await ana.waitForFunction(() => {
        const v = [...document.querySelectorAll<HTMLVideoElement>('.tile video')]
        return v.length > 0 && v.every((e) => e.videoWidth > 0)
      })
    }
    step('las 7 páginas cargan sus cámaras')
    await ana.getByRole('button', { name: 'Anterior' }).click()
    await t.roomId(ana)
  }

  if (what === 'quality') {
    for (const [preset, noise] of [['low', false], ['hd', false], ['game', false], ['game', true], ['max', false], ['max', true], ['text', false]] as const) {
      const stop = await share(beto, preset, noise)
      await playing(ana, '.stage video')
      await sleep(8000) // The encoder ramps up.
      const [out, incoming] = await Promise.all([video(beto, 'outbound-rtp'), video(ana, 'inbound-rtp')])
      console.log(`\n${preset}, ${noise ? 'ruido (peor caso)' : 'movimiento suave'}\n    envía:  ${show(out)}\n    recibe: ${show(incoming)}`)
      await stop()
      await ana.locator('.stage').waitFor({ state: 'detached' })
    }
  }

  if (what === 'screens') {
    const caro = await t.person('Caro', code), dani = await t.person('Dani', code)
    for (const p of [caro, dani]) await t.join(p)
    const publishers = [beto, caro, dani]
    let sharing = 0
    for (const screens of [1, 3]) {
      while (sharing < screens) await share(publishers[sharing++]!, 'game', true)
      for (const viewers of [20, 50, 96]) {
        const stop = crowd(room, ['--subscribers', String(viewers)])
        stops.push(stop)
        await ana.getByText(`${viewers + 4} en la sala`).waitFor({ timeout: 45_000 })
        await sleep(8000)
        const load = await serverLoad()
        const out = await video(beto, 'outbound-rtp', 3)
        console.log(`${screens} pantalla(s), ${viewers} espectadores — ${load}\n    Beto envía: ${show(out)}`)
        stop()
        await ana.getByText('4 en la sala').waitFor({ timeout: 45_000 })
      }
    }
  }
  assert.deepEqual(t.errors, [])
} catch (e) {
  await t.dump()
  throw e
} finally {
  for (const stop of stops) stop()
  await t.stop()
}
