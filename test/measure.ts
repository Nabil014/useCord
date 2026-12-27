// What Chrome costs one person (stage A of PLAN-RUST.md), on macOS or Windows.
// Needs Google Chrome, `npm run livekit`, Docker and `npm run build`. It opens real windows: don't cover them.
//   node --env-file=.env test/measure.ts [runs] [seconds]
import { spawn, spawnSync } from 'node:child_process'
import { chromium, type Page } from 'playwright-core'
import { playing, start } from './harness.ts'
import { machine, memory, processes } from './processes.ts'

process.env.HEADED ??= '1' // Without a window Chrome draws and encodes differently.

const RUNS = Number(process.argv[2] ?? 3), SECONDS = Number(process.argv[3] ?? 30)
const SERVER = 'usecord-livekit-1', MARK = `--usecord-measured=${process.pid}`
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const flags = ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows']

const t = await start([MARK, '--auto-select-tab-capture-source-by-title=PELICULA', ...flags])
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
  await sleep(10_000) // Encoders and bandwidth estimation ramp up.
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
let box = ''
function cameras(room: string, n: number) {
  box = `usecord-measure-${process.pid}-${n}`
  spawn('docker', ['run', '--rm', '--name', box, '--network', `container:${SERVER}`, '-e', 'LIVEKIT_API_KEY', '-e', 'LIVEKIT_API_SECRET',
    '-e', 'LIVEKIT_URL=ws://127.0.0.1:7880', '-e', 'LIVEKIT_LEGACY_AUTH=1', 'livekit/livekit-cli:latest', 'perf', 'load-test',
    '--room', room, '--video-publishers', String(n), '--video-codec', 'vp8'], { stdio: ['ignore', 'ignore', 'inherit'] })
}
const stopCameras = () => { if (box) spawnSync('docker', ['rm', '-f', box], { stdio: 'ignore' }); box = '' }

async function film(person: Page) {
  const page = await person.context().newPage()
  // 64 px more than 16:9: Chrome's "sharing this tab" bar takes them from what is captured.
  await page.setViewportSize({ width: 1280, height: 784 })
  await page.setContent(`<title>PELICULA</title><style>body{margin:0;overflow:hidden}canvas{display:block;width:100vw;height:100vh}</style><canvas width=2560 height=1440></canvas><script>
    const c=document.querySelector('canvas').getContext('2d');let n=0;(function f(){n++;
    c.fillStyle='#123';c.fillRect(0,0,2560,1440);for(let i=0;i<8;i++){c.fillStyle='hsl('+i*45+' 70% 50%)';c.fillRect((n*9+i*330)%2560,i*180,300,150)}
    c.fillStyle='#fff';c.font='200px sans-serif';c.fillText(n,900,760);requestAnimationFrame(f)})()</script>`)
  return page
}

try {
  const ana = await t.person('Ana', t.app.firstInvite!)
  const code = await t.invite(ana)
  const beto = await t.person('Beto', code, 2560, 1440, others)
  const room = await t.roomId(ana)
  console.log(`${machine()}\nChrome ${t.browser.version()}, ventana 1440×900, ${RUNS} repeticiones de ${SECONDS} s`)

  for (let run = 0; run < RUNS; run++) {
    await ana.reload()
    await ana.getByLabel('Mensaje', { exact: true }).waitFor()
    await ana.bringToFront()
    await sample('reposo', async () => '')

    for (const n of [6, 15]) {
      await t.join(ana)
      await ana.getByRole('button', { name: 'Encender cámara' }).click()
      cameras(room, n)
      await ana.getByText(`${n + 1} en la sala`).waitFor({ timeout: 45_000 })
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
    const alone = await film(ana)
    await alone.bringToFront()
    await sample('solo el contenido, sin llamada', async () => '')
    await alone.close()

    for (const [preset, label] of [['text', '1440p15'], ['hd', '1080p30'], ['game', '1080p60'], ['max', '1440p60']] as const) {
      await t.join(ana)
      await t.join(beto)
      const content = await film(ana)
      await ana.bringToFront()
      await ana.getByLabel('Calidad de la pantalla compartida').selectOption(preset)
      // Chrome refuses the capture if the window just lost the focus: try again.
      for (let attempt = 1; ; attempt++) {
        await ana.getByRole('button', { name: 'Compartir pantalla' }).click()
        try { await ana.getByRole('button', { name: 'Dejar de compartir' }).waitFor({ timeout: 8000 }); break }
        catch (e) { if (attempt === 4) throw e; await ana.bringToFront() }
      }
      await content.bringToFront()
      await playing(beto, '.stage video')
      await sample(`compartiendo ${label}`, async () => {
        const show = (l: Awaited<ReturnType<typeof streams>>) => l.map((s) => `${s.w}×${s.h} ${Math.round(s.fps)} fps [${s.codec}]${s.limit && s.limit !== 'none' ? ` limitado por ${s.limit}` : ''}`).join(' + ')
        return `envía ${show(await streams(ana, 'outbound-rtp'))}; se recibe ${show(await streams(beto, 'inbound-rtp'))}`
      })
      await ana.bringToFront()
      await ana.getByRole('button', { name: 'Dejar de compartir' }).click()
      await content.close()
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
