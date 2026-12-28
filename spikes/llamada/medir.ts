// Runs the spike in a local room with simulated cameras and measures it as test/measure.ts does Chrome.
//   node --env-file=../../.env medir.ts [runs] [seconds]      (from this folder, after `cargo build --release`)
// LK_CLI=<path to lk> simulates the cameras without Docker. CAMARA=falsa uses a drawn camera, for computers without one.
// PANTALLA=1 also measures sharing the first screen (Windows); a second copy of the app watches it. PANTALLA=solo skips the rest.
import { spawn, spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { AccessToken } from 'livekit-server-sdk'
import { fullScreenFilm } from '../../test/film.ts'
import { machine, memory, processes } from '../../test/processes.ts'

const RUNS = Number(process.argv[2] ?? 3), SECONDS = Number(process.argv[3] ?? 30)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const APP = resolve('target', 'release', process.platform === 'win32' ? 'llamada.exe' : 'llamada')
// On a Mac the system encodes and decodes video in services of its own.
const CODECS = /VT(En|De)coderXPCService/
const cpu = (which: (p: ReturnType<typeof processes>[number]) => boolean) => processes().filter(which)
console.log(machine())

for (let run = 0; run < RUNS; run++) {
  // 0 is the app at rest: alone in a room, with camera and audio off.
  for (const n of process.env.PANTALLA === 'solo' ? [] : [0, 6, 15]) {
    const room = `rust-${process.pid}-${run}-${n}`, box = `usecord-measure-${room}`
    const token = new AccessToken(process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET, { identity: 'rust' })
    token.addGrant({ roomJoin: true, room })
    const load = n && process.env.LK_CLI ? spawn(process.env.LK_CLI, ['perf', 'load-test', '--room', room, '--video-publishers', String(n), '--audio-publishers', '1', '--video-codec', 'vp8'], { stdio: 'ignore', env: { ...process.env, LIVEKIT_LEGACY_AUTH: '1' } }) : undefined
    if (n && !load) spawn('docker', ['run', '--rm', '--name', box, '--network', 'container:usecord-livekit-1', '-e', 'LIVEKIT_API_KEY', '-e', 'LIVEKIT_API_SECRET',
      '-e', 'LIVEKIT_URL=ws://127.0.0.1:7880', '-e', 'LIVEKIT_LEGACY_AUTH=1', 'livekit/livekit-cli:latest', 'perf', 'load-test',
      '--room', room, '--video-publishers', String(n), '--audio-publishers', '1', '--video-codec', 'vp8'], { stdio: 'ignore' })
    const app = spawn(APP, [], { env: { ...process.env, LIVEKIT_URL: 'ws://127.0.0.1:7880', LIVEKIT_TOKEN: await token.toJwt(),
      LLAMADA_CAMARA: n ? process.env.CAMARA ?? '1' : '0', ...(!n && { LLAMADA_SIN_AUDIO: '1' }), ...(process.env.FOTOS && { LLAMADA_FOTO: `${process.env.FOTOS}/llamada-${n}.png` }) },
      stdio: ['ignore', 'pipe', 'inherit'] })
    let last = ''
    app.stdout.on('data', (d: Buffer) => { last = d.toString().trim().split('\n').at(-1)! })
    try {
      await sleep(20_000)
      if (app.exitCode !== null) throw new Error('la aplicación se cerró')
      const mine = () => cpu((p) => p.pid === app.pid), system = () => cpu((p) => CODECS.test(p.command))
      const own = mine(), codecs = system(), at = Date.now(), mb: number[] = []
      while (Date.now() - at < SECONDS * 1000) { await sleep(5000); mb.push(memory([app.pid!])) }
      const elapsed = (Date.now() - at) / 1000
      const used = (before: typeof own, after: typeof own) => after.reduce((s, p) => s + p.cpu - (before.find((o) => o.pid === p.pid)?.cpu ?? 0), 0) / elapsed * 100
      // The camera sometimes fails to start; without your own video the run can't be compared.
      if (n && !last.startsWith(`recibe ${n + 1} videos`)) console.log(`NO VÁLIDA, no se ven todas las cámaras (${n} y la propia): ${last}`)
      else console.log(`${n ? `llamada ${n} cámaras` : 'reposo'}: ${Math.round(mb.reduce((a, b) => a + b) / mb.length)} MB, CPU ${used(own, mine()).toFixed(0)} % + códecs del sistema ${used(codecs, system()).toFixed(0)} % | ${last}`)
    } finally {
      app.kill()
      load?.kill()
      if (n && !load) spawnSync('docker', ['rm', '-f', box], { stdio: 'ignore' })
    }
  }

  for (const quality of process.env.PANTALLA ? ['text', 'hd', 'game', 'max'] : []) {
    const room = `rust-${process.pid}-${run}-${quality}`
    const open = async (identity: string, screen: string) => {
      const token = new AccessToken(process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET, { identity })
      token.addGrant({ roomJoin: true, room })
      return spawn(APP, [], { env: { ...process.env, LIVEKIT_URL: 'ws://127.0.0.1:7880', LIVEKIT_TOKEN: await token.toJwt(), LLAMADA_CAMARA: '0', LLAMADA_PANTALLA: screen },
        stdio: ['ignore', 'pipe', 'inherit'] })
    }
    const viewer = await open('mira', ''), app = await open('comparte', quality)
    await sleep(3000) // Its window opens first, so the film covers it.
    const closeFilm = await fullScreenFilm()
    let last = ''
    viewer.stdout!.on('data', (d: Buffer) => { last = d.toString().trim().split('\n').at(-1)! })
    try {
      await sleep(20_000)
      if (app.exitCode !== null || viewer.exitCode !== null) throw new Error('la aplicación se cerró')
      const total = () => cpu((p) => p.pid === app.pid)[0]!.cpu
      const before = total(), at = Date.now(), mb: number[] = []
      while (Date.now() - at < SECONDS * 1000) { await sleep(5000); mb.push(memory([app.pid!])) }
      console.log(`compartiendo ${quality}: ${Math.round(mb.reduce((a, b) => a + b) / mb.length)} MB, CPU ${((total() - before) / (Date.now() - at) * 1e5).toFixed(0)} % | quien mira ${last}`)
    } finally {
      app.kill()
      viewer.kill()
      await closeFilm()
    }
  }
}
