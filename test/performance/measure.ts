// What Chrome costs one person (stage A of PLAN-RUST.md), on macOS or Windows.
// Needs Google Chrome, `npm run livekit`, Docker and `npm run build`. It opens real windows: don't cover them.
//   node --env-file=.env test/performance/measure.ts [runs] [seconds]
// LK_CLI=<path to lk> simulates the cameras without Docker: on Windows its clock spoils Chrome's bandwidth estimate.
// SIN_RED=1 turns off redundant audio in the measured page. SOLO=<regular expression> measures only those scenarios.
// CALENTAR=<seconds> waits longer than 10 before each measurement.
// PANTALLA=1 shares the real screen, showing the same content, instead of a tab. With a single monitor: PANTALLA='Entire screen'.
// Don't add --use-fake-ui-for-media-stream: Chrome would share a made-up screen at 20 fps.
import { type ChildProcess, spawn, spawnSync } from 'node:child_process'
import { chromium, type Page } from 'playwright-core'
import { FILM, fullScreenFilm } from './film.ts'
import { inRoom, playing, start } from '../support/browser.ts'
import { machine, memory, processes } from './processes.ts'

process.env.HEADED ??= '1' // Without a window Chrome draws and encodes differently.

const RUNS = Number(process.argv[2] ?? 3), SECONDS = Number(process.argv[3] ?? 30), WARM = Number(process.env.CALENTAR ?? 10)
const SERVER = 'usecord-livekit-1', MARK = `--usecord-measured=${process.pid}`
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const flags = ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows']

const REAL = !!process.env.PANTALLA, want = (name: string) => new RegExp(process.env.SOLO ?? '').test(name)
const t = await start([MARK, REAL ? '--auto-select-desktop-capture-source=' + (process.env.PANTALLA === '1' ? 'Screen 1' : process.env.PANTALLA) : '--auto-select-tab-capture-source-by-title=PELICULA', ...(REAL ? ['--lang=en-US'] : []), ...flags])
// Everyone else lives in another Chrome, which is not measured.
const others = await chromium.launch({ channel: 'chrome', args: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', ...flags] })

// ---- processes ----
/** The measured Chrome and its children, and apart, the system services that encode and decode video for any app. */
function measured() {
  const all = processes()
  const chrome = new Set(all.filter((p) => p.command.includes(MARK)).map((p) => p.pid))
  for (let size = 0; size !== chrome.size;) { size = chrome.size; for (const p of all) if (chrome.has(p.parent)) chrome.add(p.pid) }
  return { chrome: all.filter((p) => chrome.has(p.pid)), video: all.filter((p) => /VT(En|De)coderXPCService/.test(p.command)) }
}
// ---- what is really encoded and decoded ----
async function streams(page: Page, direction: 'outbound-rtp' | 'inbound-rtp') {
  return page.evaluate(async (type) => {
    const out: { key: string; w: number; h: number; fps: number; codec: string; limit: string }[] = []
    for (const pc of (window as unknown as { pcs: RTCPeerConnection[] }).pcs) {
      for (const s of (await pc.getStats()).values()) {
        if (s.type !== type || s.kind !== 'video' || !s.framesPerSecond) continue
        out.push({ key: s.id, w: s.frameWidth, h: s.frameHeight, fps: s.framesPerSecond,
          codec: s.encoderImplementation ?? s.decoderImplementation ?? '?', limit: s.qualityLimitationReason ?? '' })
      }
    }
    return out.sort((a, b) => b.h - a.h)
  }, direction)
}

interface Sample { memory: number; cpu: number; videoCpu: number; note: string }
const results: Record<string, Sample[]> = {}
async function sample(name: string, note: () => Promise<string>) {
  await sleep(WARM * 1000) // Encoders and bandwidth estimation ramp up.
  const before = measured(), at = Date.now()
  const mb: number[] = []
  while (Date.now() - at < SECONDS * 1000) { await sleep(5000); mb.push(memory(measured().chrome.map((p) => p.pid))) }
  const after = measured(), elapsed = (Date.now() - at) / 1000
  const used = (kind: 'chrome' | 'video') => after[kind].reduce((n, p) => n + p.cpu - (before[kind].find((o) => o.pid === p.pid)?.cpu ?? 0), 0) / elapsed * 100
  const s = { memory: mb.reduce((a, b) => a + b, 0) / mb.length, cpu: used('chrome'), videoCpu: used('video'), note: await note() }
  ;(results[name] ??= []).push(s)
  console.log(`${name}: ${Math.round(s.memory)} MB, CPU ${s.cpu.toFixed(0)} % + códecs del sistema ${s.videoCpu.toFixed(0)} % | ${s.note}`)
}

// ---- simulated cameras, from LiveKit's own load tester ----
let box = '', native: ChildProcess | undefined
function cameras(room: string, n: number) {
  if (process.env.LK_CLI) {
    native = spawn(process.env.LK_CLI, ['perf', 'load-test', '--room', room, '--video-publishers', String(n), '--video-codec', 'vp8'], { stdio: 'ignore', env: { ...process.env, LIVEKIT_LEGACY_AUTH: '1' } })
    return
  }
  box = `usecord-measure-${process.pid}-${n}`
  spawn('docker', ['run', '--rm', '--name', box, '--network', `container:${SERVER}`, '-e', 'LIVEKIT_API_KEY', '-e', 'LIVEKIT_API_SECRET',
    '-e', 'LIVEKIT_URL=ws://127.0.0.1:7880', '-e', 'LIVEKIT_LEGACY_AUTH=1', 'livekit/livekit-cli:latest', 'perf', 'load-test',
    '--room', room, '--video-publishers', String(n), '--video-codec', 'vp8'], { stdio: ['ignore', 'ignore', 'inherit'] })
}
const stopCameras = () => { native?.kill(); native = undefined; if (box) spawnSync('docker', ['rm', '-f', box], { stdio: 'ignore' }); box = '' }

async function film(person: Page) {
  const page = await person.context().newPage()
  // 64 px more than 16:9: Chrome's "sharing this tab" bar takes them from what is captured.
  await page.setViewportSize({ width: 1280, height: 784 })
  await page.setContent(FILM)
  return page
}

try {
  const ana = await t.person('Ana', t.app.firstInvite!)
  const code = await t.invite(ana)
  const beto = await t.person('Beto', code, 2560, 1440, others)
  const room = await t.roomId(ana)
  if (process.env.SIN_RED) for (const p of [ana, beto]) {
    await p.addInitScript(() => {
      const set = RTCPeerConnection.prototype.setRemoteDescription as (d: RTCSessionDescriptionInit) => Promise<void>
      RTCPeerConnection.prototype.setRemoteDescription = function (this: RTCPeerConnection, d: RTCSessionDescriptionInit) {
        let sdp = d.sdp ?? ''
        for (const [, id] of [...sdp.matchAll(/a=rtpmap:(\d+) red\/48000/g)]) {
          sdp = sdp.replace(new RegExp(`(m=audio [^\\r\\n]*?) ${id}(?= |\\r)`, 'g'), '$1').replace(new RegExp(`a=(rtpmap|fmtp|rtcp-fb):${id} [^\\r\\n]*\\r\\n`, 'g'), '')
        }
        return set.call(this, { type: d.type, sdp })
      } as typeof RTCPeerConnection.prototype.setRemoteDescription
    })
    await p.reload()
    await p.getByLabel('Mensaje', { exact: true }).waitFor()
  }
  console.log(`${machine()}\nChrome ${t.browser.version()}, ventana 1440×900, ${RUNS} repeticiones de ${SECONDS} s`)

  for (let run = 0; run < RUNS; run++) {
    await ana.reload()
    await ana.getByLabel('Mensaje', { exact: true }).waitFor()
    await ana.bringToFront()
    if (want('reposo')) await sample('reposo', async () => '')

    for (const n of [6, 15]) {
      if (!want(`llamada ${n} cámaras`)) continue
      await t.join(ana)
      await ana.getByRole('main').getByRole('button', { name: 'Encender cámara' }).click()
      await ana.getByRole('button', { name: 'Activar cámara' }).click()
      cameras(room, n)
      await inRoom(ana, n + 1, 45_000)
      await ana.waitForFunction((count) => {
        const v = [...document.querySelectorAll<HTMLVideoElement>('.tile video')]
        return v.length === count && v.every((e) => e.videoWidth > 0 && !e.paused)
      }, n + 1, { timeout: 45_000 })
      await sample(`llamada ${n} cámaras`, async () => {
        const list = await streams(ana, 'inbound-rtp')
        const sizes = [...new Set(list.map((s) => `${s.w}×${s.h}`))].join(', ')
        return `recibe ${list.length} videos (${sizes}), ${Math.round(Math.min(...list.map((s) => s.fps)))}+ fps [${list[0]?.codec}]`
      })
      stopCameras()
      await ana.locator('.controls').getByRole('button', { name: 'Salir' }).click()
    }

    // The tab being shared costs something by itself: measured alone, to tell it apart.
    if (want('solo el contenido')) {
      const alone = await film(ana)
      await alone.bringToFront()
      await sample('solo el contenido, sin llamada', async () => '')
      await alone.close()
    }

    for (const [preset, label] of [['text', '1440p15'], ['hd', '1080p30'], ['game', '1080p60'], ['max', '1440p60']] as const) {
      if (!want(`compartiendo ${label}`)) continue
      await t.join(ana)
      await t.join(beto)
      const content = REAL ? undefined : await film(ana)
      await ana.bringToFront()
      await ana.getByRole('main').getByRole('button', { name: 'Resolución de la pantalla compartida' }).click()
      await ana.locator(`main .share button[value="${preset}"]`).click()
      // Chrome refuses the capture if the window just lost the focus: try again.
      for (let attempt = 1; ; attempt++) {
        await ana.getByRole('main').getByRole('button', { name: 'Compartir pantalla' }).click()
        try { await ana.getByRole('main').getByRole('button', { name: 'Dejar de compartir' }).waitFor({ timeout: 8000 }); break }
        catch (e) { if (attempt === 4) throw e; await ana.bringToFront() }
      }
      await content?.bringToFront()
      const closeFilm = REAL ? await fullScreenFilm() : undefined
      await beto.getByRole('button', { name: 'Enfocar la pantalla de Ana' }).click()
      await playing(beto, '.stage video')
      await sample(`compartiendo ${label}`, async () => {
        const show = (l: Awaited<ReturnType<typeof streams>>) => l.map((s) => `${s.w}×${s.h} ${Math.round(s.fps)} fps [${s.codec}]${s.limit && s.limit !== 'none' ? ` limitado por ${s.limit}` : ''}`).join(' + ')
        return `envía ${show(await streams(ana, 'outbound-rtp'))}; se recibe ${show(await streams(beto, 'inbound-rtp'))}`
      })
      await closeFilm?.()
      await ana.bringToFront()
      await ana.getByRole('main').getByRole('button', { name: 'Dejar de compartir' }).click()
      await content?.close()
      for (const p of [ana, beto]) await p.locator('.controls').getByRole('button', { name: 'Salir' }).click()
    }
  }

  const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]!
  console.log('\n| Escenario | Memoria (MB) | CPU de Chrome (% de un núcleo) | CPU de códecs del sistema (%) |\n|---|---|---|---|')
  for (const [name, list] of Object.entries(results)) {
    console.log(`| ${name} | ${Math.round(median(list.map((s) => s.memory)))} | ${Math.round(median(list.map((s) => s.cpu)))} | ${Math.round(median(list.map((s) => s.videoCpu)))} |`)
  }
} catch (e) {
  await t.dump()
  throw e
} finally {
  stopCameras()
  await others.close()
  await t.stop()
}
