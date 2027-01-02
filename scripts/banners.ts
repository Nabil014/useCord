// Draws the smooth sample banners into public/banners. Only needed to change them: node scripts/banners.ts
// Chrome encodes each frame as WebP; joining them is just a container around the same data.
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { SAMPLE_BANNERS } from '../src/features/profile/banners.ts'

const WIDTH = 720, HEIGHT = 240, FRAMES = 60, FRAME_MS = 60

/** Runs in the browser. Everything moves a whole number of turns, so the end meets the start. */
async function draw({ id, width: W, height: H, frames }: { id: string; width: number; height: number; frames: number }) {
  const canvas = document.createElement('canvas')
  canvas.width = W; canvas.height = H
  const c = canvas.getContext('2d', { alpha: false })!
  const TAU = Math.PI * 2
  let seed = 7
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const many = <T>(n: number, make: (i: number) => T) => Array.from({ length: n }, (_, i) => make(i))
  const sky = (...colors: string[]) => {
    const g = c.createLinearGradient(0, 0, 0, H)
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
    c.fillStyle = g; c.fillRect(0, 0, W, H)
  }
  const glow = (x: number, y: number, r: number, rgb: string, a: number) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`)
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2)
  }
  const stars = many(90, () => ({ x: random() * W, y: random() * H, r: .5 + random() * 1.1, at: random() }))
  const twinkle = (t: number, below = H) => { for (const s of stars) if (s.y < below) {
    c.fillStyle = `rgba(255,255,255,${.45 + .4 * Math.sin(TAU * (t + s.at))})`
    c.beginPath(); c.arc(s.x, s.y, s.r, 0, TAU); c.fill()
  } }
  const drops = many(130, () => ({ x: random() * W, y: random(), length: 10 + random() * 16, laps: 2 + Math.floor(random() * 2), a: .15 + random() * .3 }))
  const flying = many(200, () => ({ angle: random() * TAU, far: .1 + random() * .9, at: random() }))
  const towers = many(19, (i) => ({ x: i * 40 - 10, w: 34 + random() * 14, h: 60 + random() * 105,
    lights: many(40, () => random()) }))
  const scenes: Record<string, (t: number) => void> = {
    aurora(t) {
      sky('#050b1e', '#0b2036', '#103a45')
      twinkle(t, 170)
      c.globalCompositeOperation = 'lighter'
      for (const [i, rgb] of ['60,255,170', '70,190,255', '170,90,255'].entries()) for (let x = -20; x < W + 20; x += 6) {
        const wave = Math.sin(x / 95 + i * 2 + TAU * t) + .5 * Math.sin(x / 41 + i - TAU * t)
        const top = 30 + i * 18 + wave * 17, tall = 105 + 28 * Math.sin(x / 63 - TAU * t + i)
        const g = c.createLinearGradient(0, top, 0, top + tall)
        const a = .17 + .1 * Math.sin(x / 57 + TAU * t + i * 3)
        g.addColorStop(0, `rgba(${rgb},0)`); g.addColorStop(.65, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`)
        c.fillStyle = g; c.fillRect(x, top, 12, tall)
      }
      c.globalCompositeOperation = 'source-over'
      c.fillStyle = '#040913'; c.beginPath(); c.moveTo(0, H)
      for (let x = 0; x <= W; x += 6) c.lineTo(x, 202 - 17 * Math.sin(x / 70) - 9 * Math.sin(x / 23 + 1))
      c.lineTo(W, H); c.fill()
    },
    olas(t) {
      sky('#3b2a6b', '#e2607f', '#ffbe7a')
      glow(500, 118, 150, '255,240,190', .55)
      c.fillStyle = '#fff0c4'; c.beginPath(); c.arc(500, 118, 36, 0, TAU); c.fill()
      for (const [i, color] of ['#b04f86', '#7c3f86', '#4c3278', '#2a2459'].entries()) {
        c.fillStyle = color; c.beginPath(); c.moveTo(0, H)
        const turn = TAU * t * (i % 2 ? -1 : 1)
        for (let x = 0; x <= W; x += 4) c.lineTo(x, 132 + i * 27 + (7 + i * 2) * Math.sin(x / (52 + i * 14) + turn + i * 2) + 3 * Math.sin(x / 24 - turn))
        c.lineTo(W, H); c.fill()
      }
    },
    galaxia(t) {
      sky('#07061a', '#140b33', '#07061a')
      glow(220 + 20 * Math.sin(TAU * t), 90, 220, '110,60,220', .45)
      glow(520 + 20 * Math.cos(TAU * t), 150, 240, '30,110,220', .4)
      for (const s of flying) {
        const near = (s.at + t) % 1, r = near ** 2 * 440 * s.far + 8, tail = r * (1 - .09 * near)
        c.strokeStyle = `rgba(225,230,255,${Math.min(1, near * 2) * Math.min(1, (1 - near) * 5)})`; c.lineWidth = .5 + near * 1.8
        c.beginPath(); c.moveTo(W / 2 + Math.cos(s.angle) * tail, H / 2 + Math.sin(s.angle) * tail)
        c.lineTo(W / 2 + Math.cos(s.angle) * (r + 1), H / 2 + Math.sin(s.angle) * (r + 1)); c.stroke()
      }
    },
    neon(t) {
      const horizon = 140
      sky('#12062e', '#4a1168', '#12062e')
      twinkle(t, 100)
      glow(W / 2, 100, 170, '255,70,170', .5)
      const sun = c.createLinearGradient(0, 35, 0, horizon)
      sun.addColorStop(0, '#ffe05c'); sun.addColorStop(1, '#ff2f92')
      c.fillStyle = sun; c.beginPath(); c.arc(W / 2, 105, 68, Math.PI, 0); c.lineTo(W / 2 + 68, horizon); c.lineTo(W / 2 - 68, horizon); c.fill()
      c.fillStyle = '#3f0f5e'; for (let i = 0; i < 5; i++) c.fillRect(W / 2 - 68, 88 + i * 11, 136, 1.5 + i)
      c.fillStyle = '#0c0420'; c.fillRect(0, horizon, W, H - horizon)
      c.strokeStyle = '#ff4fd0'; c.lineWidth = 1.5
      for (let i = -24; i <= 24; i++) { c.beginPath(); c.moveTo(W / 2 + i * 17, horizon); c.lineTo(W / 2 + i * 95, H); c.stroke() }
      for (let i = 0; i < 12; i++) {
        const y = horizon + 100 * ((i + (t * 4) % 1) / 12) ** 2.2
        c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke()
      }
    },
    lluvia(t) {
      sky('#0d1526', '#1c2c47', '#34425f')
      glow(560, 60, 130, '190,210,255', .25)
      for (const [i, b] of towers.entries()) {
        c.fillStyle = i % 2 ? '#0c1322' : '#111b2e'; c.fillRect(b.x, H - b.h, b.w, b.h)
        b.lights.forEach((light, n) => {
          const y = H - b.h + 9 + Math.floor(n / 3) * 13
          if (light < .55 || y > H - 6) return
          const on = light > .95 ? .5 + .35 * Math.sin(TAU * (t + light * 9)) : .8
          c.fillStyle = `rgba(255,205,120,${on})`; c.fillRect(b.x + 7 + (n % 3) * 9, y, 4, 6)
        })
      }
      c.lineWidth = 1.2
      for (const d of drops) {
        const y = ((d.y + t * d.laps) % 1) * (H + 40) - 30
        c.strokeStyle = `rgba(185,215,255,${d.a})`; c.beginPath(); c.moveTo(d.x, y); c.lineTo(d.x - d.length * .18, y + d.length); c.stroke()
      }
    },
    lava(t) {
      sky('#2b0a3d', '#5a1150', '#8f1d4a')
      for (let i = 0; i < 9; i++) {
        const x = 40 + i * 80 + 38 * Math.sin(TAU * (t + i * .37)), y = H / 2 + 78 * Math.sin(TAU * (t * (i % 3 ? 1 : -1) + i * .21))
        glow(x, y, 85 + 22 * Math.sin(TAU * (t + i * .13)), ['255,120,60', '255,60,120', '255,190,80'][i % 3]!, .85)
      }
    },
  }
  const out: string[] = []
  for (let i = 0; i < frames; i++) {
    scenes[id]!(i / frames)
    out.push(canvas.toDataURL('image/webp', .72).split(',')[1]!)
  }
  return out
}

const u24 = (n: number) => Buffer.from([n & 255, (n >> 8) & 255, (n >> 16) & 255])
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b }
const chunk = (name: string, data: Buffer) => Buffer.concat([Buffer.from(name), u32(data.length), data, Buffer.alloc(data.length % 2)])
/** The image itself, without the color profile Chrome may put around it. */
function picture(file: Buffer) {
  for (let at = 12; at < file.length;) {
    const size = file.readUInt32LE(at + 4), end = at + 8 + size + size % 2
    if (file.toString('latin1', at, at + 4) === 'VP8 ') return file.subarray(at, end)
    at = end
  }
  throw new Error('Chrome devolvió un fotograma con otro formato.')
}
function join(frames: Buffer[]) {
  const size = Buffer.concat([u24(WIDTH - 1), u24(HEIGHT - 1)])
  const body = Buffer.concat([Buffer.from('WEBP'),
    chunk('VP8X', Buffer.concat([Buffer.from([2, 0, 0, 0]), size])), // 2: it is animated.
    chunk('ANIM', Buffer.alloc(6)), // Loops forever.
    ...frames.map((f) => {
      return chunk('ANMF', Buffer.concat([Buffer.alloc(6), size, u24(FRAME_MS), Buffer.from([2]), picture(f)]))
    })])
  return Buffer.concat([Buffer.from('RIFF'), u32(body.length), body])
}

const dir = new URL('../public/banners/', import.meta.url)
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  await Promise.all(SAMPLE_BANNERS.filter((b) => b.file.endsWith('.webp')).map(async ({ file: name }) => {
    const id = name.replace('.webp', '')
    const page = await browser.newPage()
    const file = join((await page.evaluate(draw, { id, width: WIDTH, height: HEIGHT, frames: FRAMES })).map((f) => Buffer.from(f, 'base64')))
    await writeFile(new URL(id + '.webp', dir), file)
    console.log(id, Math.round(file.length / 1024) + ' KB')
  }))
} finally { await browser.close() }
