// Draws the pixel-art banners into public/banners. Only needed to change them: node scripts/pixel-banners.ts
// Small on purpose (240 × 80): the page enlarges them without blurring, so each one weighs under 100 KB.
import { writeFile } from 'node:fs/promises'

const W = 240, H = 80, FRAMES = 48, FRAME_CS = 8, TURN = Math.PI * 2
const { sin, cos, hypot, abs, max, min, floor, round, exp, atan2 } = Math

/** Which of 16 thresholds each pixel has: mixing two colors this way looks like a gradient. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((n) => n / 16 + 1 / 32)
const threshold = (x: number, y: number) => BAYER[(y & 3) * 4 + (x & 3)]!
const rgb = (color: string) => parseInt(color.slice(1), 16)
const many = <T>(n: number, make: (i: number) => T) => Array.from({ length: n }, (_, i) => make(i))
type Where = (x: number, y: number) => boolean

/** Always the same numbers, so drawing again gives the same file. */
function dice(seed: number) {
  let s = seed * 7919 + 13
  const next = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
  next(); next()
  return { next, whole: (a: number, b: number) => a + floor(next() * (b - a + 1)), pick: <T>(list: T[]) => list[floor(next() * list.length)]! }
}

class Picture {
  data = new Uint32Array(W * H)
  dot(x: number, y: number, color: string) {
    x = round(x); y = round(y)
    if (x >= 0 && x < W && y >= 0 && y < H) this.data[y * W + x] = rgb(color)
  }
  box(x: number, y: number, w: number, h: number, color: string) {
    x = round(x); y = round(y); w = round(w); h = round(h)
    for (let j = max(0, y); j < min(H, y + h); j++) for (let i = max(0, x); i < min(W, x + w); i++) this.data[j * W + i] = rgb(color)
  }
  fill(where: Where, color: string) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (where(x, y)) this.data[y * W + x] = rgb(color)
  }
  /** `value` goes from 0 to 1 along the colors. */
  gradient(value: (x: number, y: number) => number, colors: string[], where: Where = () => true) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!where(x, y)) continue
      const at = min(.9999, max(0, value(x, y))) * (colors.length - 1)
      const i = floor(at) + (at % 1 > threshold(x, y) ? 1 : 0)
      this.data[y * W + x] = rgb(colors[min(i, colors.length - 1)]!)
    }
  }
  glow(cx: number, cy: number, r: number, color: string, strength: number) {
    this.fill((x, y) => (1 - hypot((x - cx) / r, (y - cy) / r)) * strength * .9 > threshold(x, y), color)
  }
  disc(cx: number, cy: number, r: number, color: string) { this.fill((x, y) => hypot(x - cx, y - cy) < r, color) }
  line(x0: number, y0: number, x1: number, y1: number, color: string) {
    const n = floor(max(abs(x1 - x0), abs(y1 - y0))) + 1
    for (let i = 0; i <= n; i++) this.dot(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, color)
  }
  sprite(x: number, y: number, rows: string[], colors: Record<string, string>) {
    rows.forEach((row, j) => [...row].forEach((c, i) => { if (colors[c]) this.dot(x + i, y + j, colors[c]) }))
  }
}

/** `t` goes from 0 to 1. Everything moves a whole number of turns, so the end meets the start. */
type Scene = (p: Picture, t: number, frame: number) => void
const SCENES: Record<string, () => Scene> = {
  /** A desk at night: city, lamp, code on the screen and a sleeping cat. */
  trasnoche() {
    const r = dice(4)
    const stars = many(26, () => ({ x: r.whole(66, 141), y: r.whole(8, 30), at: r.next() }))
    const towers: { x: number; w: number; h: number; lights: { on: number; blink: number }[] }[] = []
    for (let x = 63; x < 146;) {
      const w = r.whole(7, 13)
      towers.push({ x, w, h: r.whole(12, 27), lights: many(60, () => ({ on: r.next(), blink: r.next() })) })
      x += w
    }
    const books: { shelf: number; x: number; w: number; h: number; color: string }[] = []
    for (const shelf of [24, 46]) for (let x = 7; x < 50;) {
      const w = r.pick([2, 3, 3, 4])
      books.push({ shelf, x, w: min(w, 53 - x), h: r.whole(9, 14), color: r.pick(['#e8505b', '#f9a03f', '#4fb0c6', '#7d5ba6', '#f4d35e', '#3d6fb5', '#d98cb3']) })
      x += w + (r.next() < .2 ? 1 : 0)
    }
    const code = many(12, () => ({ x: r.whole(0, 3) * 2, w: r.whole(5, 18), color: r.pick(['#7ef0d0', '#ff8fb8', '#ffd56b', '#8fb4ff']) }))
    return (p, t, frame) => {
      p.gradient((x, y) => y / 80 * .9 + .05 * x / 240, ['#2b1b4d', '#3a2160', '#4a2768', '#5a2c68'])
      p.fill((x, y) => x % 12 === 0 && y % 3 > 0, '#33205a')
      p.glow(160, 40, 48, '#7c3f66', .8); p.glow(160, 40, 28, '#c9685c', .7)
      for (const y of [24, 46]) { p.box(4, y, 52, 2, '#c07a4a'); p.box(4, y + 2, 52, 1, '#6b3a3a') }
      for (const b of books) { p.box(b.x, b.shelf - b.h, b.w, b.h, b.color); p.box(b.x, b.shelf - b.h + 2, b.w, 1, '#fff1d0') }
      // The window.
      p.box(62, 3, 86, 52, '#1d1338'); p.box(63, 4, 84, 50, '#d08a55')
      const glass: Where = (x, y) => x >= 65 && x < 145 && y >= 6 && y < 52
      p.gradient((_, y) => (y - 6) / 46, ['#141545', '#2a2274', '#5a2f93', '#a8429a', '#f0708c', '#ffb27a'], glass)
      for (const s of stars) { const light = sin(TURN * (t * 2 + s.at)); if (light > -.4) p.dot(s.x, s.y, light > .3 ? '#fff6dd' : '#a79be0') }
      p.glow(124, 18, 13, '#8d62c4', .8); p.disc(124, 18, 7, '#fff0c9'); p.disc(121.5, 16.5, 1.6, '#e8cfa4'); p.disc(126.5, 20.5, 1.3, '#e8cfa4')
      towers.forEach(({ x, w, h, lights }, i) => {
        const left = max(65, x)
        p.box(left, 52 - h, min(145, x + w) - left, h, ['#231848', '#2f1d58', '#1a1238'][i % 3]!)
        lights.forEach(({ on, blink }, n) => {
          const lx = x + 1 + (n % 4) * 3, ly = 54 - h + floor(n / 4) * 3
          if (lx >= x + w - 1 || ly >= 51 || !glass(lx, ly) || on <= .5 || (blink > .86 && (t + blink * 7) % 1 < .4)) return
          p.dot(lx, ly, on > .65 ? '#ffd76e' : '#ff9d6b')
        })
      })
      p.box(104, 6, 2, 46, '#d08a55'); p.box(65, 28, 80, 2, '#d08a55'); p.box(60, 54, 90, 3, '#e8a56a'); p.box(60, 57, 90, 1, '#6b3a3a')
      // String lights.
      for (let x = 0; x < W; x++) {
        const k = (x % 60) / 60, y = 2 + round(20 * k * (1 - k))
        p.dot(x, y, '#1a1030')
        if (x % 10 !== 5) continue
        const i = floor(x / 10), color = ['#ffd34e', '#ff6f91', '#6ce5e8', '#9dff8a'][i % 4]!, on = sin(TURN * (t * 2 + i * .27)) > -.35
        if (on) p.glow(x + .5, y + 2, 5, color, .45)
        p.box(x, y + 1, 2, 2, on ? color : '#5d4a7a')
      }
      p.box(0, 62, W, 3, '#e09a5c'); p.box(0, 65, W, 2, '#a85f45'); p.box(0, 67, W, 13, '#5b2c49')
      for (let x = 0; x < W; x += 40) { p.box(x, 69, 38, 11, '#6d3550'); p.box(x + 16, 72, 6, 2, '#e09a5c') }
      // Lamp, screen and a steaming cup.
      p.box(152, 60, 14, 2, '#241536'); p.line(159, 60, 155, 46, '#f2f0ff'); p.line(155, 46, 161, 38, '#f2f0ff')
      p.box(157, 34, 10, 2, '#ffcf5a'); p.box(155, 36, 14, 2, '#ffb63d'); p.box(158, 38, 8, 1, '#fffbe0')
      p.box(176, 33, 38, 24, '#15102b'); p.box(192, 57, 6, 3, '#2a2148'); p.box(186, 60, 18, 2, '#2a2148'); p.box(178, 35, 34, 19, '#1b2352')
      for (let j = 0; j < 6; j++) { const l = code[(j + floor(t * 12)) % 12]!; p.box(180 + l.x, 37 + j * 3, l.w, 1, l.color) }
      if (frame % 12 < 6) p.box(207, 52, 2, 1, '#ffffff')
      p.box(168, 55, 7, 7, '#ff6f91'); p.box(168, 55, 7, 1, '#ffd0dc')
      p.box(175, 57, 2, 1, '#ff6f91'); p.box(176, 58, 1, 2, '#ff6f91'); p.box(175, 60, 1, 1, '#ff6f91')
      for (let k = 0; k < 9; k++) if ((k + (frame >> 2)) % 4) p.dot(171 + 1.6 * sin(k * .8 - TURN * t * 2), 53 - k, k < 5 ? '#e9d8f5' : '#a987b8')
      // The cat breathes, and sometimes flicks its tail.
      const breath = sin(TURN * t * 2) > 0 ? 1 : 0, fur = '#1c1430'
      p.fill((x, y) => ((x - 227) / 11) ** 2 + ((y - 61) / (8 + breath * .6)) ** 2 < 1 && y < 62, fur)
      p.fill((x, y) => ((x - 229) / 8) ** 2 + ((y - 55.5 + breath * .4) / 2.2) ** 2 < 1, '#3d2b62')
      p.disc(218, 57.5, 5, fur); p.box(214, 51, 2, 3, fur); p.box(220, 51, 2, 3, fur)
      p.dot(215, 52, '#ff8fb8'); p.dot(220, 52, '#ff8fb8'); p.box(215, 58, 2, 1, '#ffb27a'); p.box(219, 58, 2, 1, '#ffb27a'); p.dot(217, 60, '#ff8fb8')
      const flick = t < .5 ? round(2 * sin(TURN * t * 4)) : 0
      for (let i = 0; i < 11; i++) p.box(235 + (i > 5 ? 1 : 0) + (i > 7 ? flick : 0), 60 + i, 2, 1, fur)
    }
  },

  /** A ringed planet, its moon and a passing ship. */
  orbita() {
    const r = dice(2)
    const stars = many(120, () => ({ x: r.whole(0, 239), y: r.whole(0, 70), at: r.next() }))
    const clouds = many(16, () => ({ x: 20 + r.next() * 220, w: 22 + r.next() * 26, y: 10 + r.next() * 50, h: 8 + r.next() * 12 }))
    const nebula = many(W * H, (i) => clouds.reduce((sum, c) => sum + exp(-(((i % W - c.x) / c.w) ** 2 + ((floor(i / W) - c.y) / c.h) ** 2)) * .27, 0))
    const px = 168, py = 32, radius = 23
    /** Coordinates along the tilted rings. */
    const tilt = (x: number, y: number) => [(x - px) * cos(-.32) - (y - py) * sin(-.32), (x - px) * sin(-.32) + (y - py) * cos(-.32)] as const
    const ship = ['...rr..........', '..rrww.........', 'rrwwwwwwww.....', '.wwwwwwwbbww...', 'gwwwwwwwbbbwwr.', '.sssssssssss...', 'rrssssssss.....', '..rrss.........', '...rr..........']
    return (p, t, frame) => {
      p.gradient((x, y) => nebula[y * W + x]!, ['#080720', '#120d3a', '#2a1366', '#5a1e92', '#a62fa6', '#ff5f9e'])
      for (const s of stars) {
        const light = sin(TURN * (t * 2 + s.at))
        p.dot(s.x, s.y, light > .2 ? '#ffffff' : '#8f86d8')
        if (s.at > .94 && light > .3) for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) p.dot(s.x + i, s.y + j, '#b8b0ff')
      }
      const rings = (front: boolean) => {
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const [u, v] = tilt(x, y), at = hypot(u / 46, v / 11)
          if (at >= 1 || at <= .62 || (v > 0) !== front) continue
          const shine = sin(atan2(v / 11, u / 46) * 9 + TURN * t) > .93
          p.dot(x, y, shine ? '#fff6d0' : at < .7 ? '#d9709a' : at > .72 && at < .77 ? '#6b2a7a' : at > .9 ? '#ff9a62' : '#ffcf6e')
        }
      }
      rings(false)
      p.gradient((x, y) => {
        const [u, v] = tilt(x, y)
        return .5 + (-(x - px) * .55 - (y - py) * .75) / radius * .5 + sin((v + 1.5 * sin(u / 7 + TURN * t)) / 2.9) * .09
      }, ['#3a0f5c', '#8a1f7a', '#e2467f', '#ff8a5e', '#ffd27a'], (x, y) => hypot(x - px, y - py) < radius)
      rings(true)
      const mx = px + 60 * cos(TURN * t), my = py + 15 * sin(TURN * t) - 4
      if (sin(TURN * t) >= 0 || hypot(mx - px, my - py) >= radius + 3) { p.disc(mx, my, 4.2, '#2a8fb8'); p.disc(mx - 1, my - 1, 2.8, '#7ff0f2') }
      const sx = 88 + 3 * sin(TURN * t), sy = 26 + 3 * sin(TURN * t * 2)
      for (let i = 0; i < 14 + (frame % 3) * 3; i++) p.dot(sx - 2 - i, sy + 4 + (r.next() - .5) * (1 + i * .12), i < 4 ? '#fff3b0' : i < 9 ? '#ff9a3d' : '#e0407f')
      p.sprite(sx, sy, ship, { r: '#ff4d6d', w: '#f6f2ff', b: '#4fd8ff', g: '#8d86b8', s: '#b5aede' })
      if (frame >= 30 && frame < 40) { // A shooting star.
        const k = (frame - 30) * 7
        for (let i = 0; i < 14; i++) p.dot(20 + k - i, 6 + k * .35 - i * .35, i < 5 ? '#ffffff' : '#a89cff')
      }
      const ground = (x: number) => 63 + 2.5 * sin(x / 19) + 1.4 * sin(x / 7 + 1)
      p.gradient((x, y) => (y - ground(x)) / 20, ['#b45fd0', '#6b2fa8', '#3a1a70'], (x, y) => y >= ground(x))
      p.fill((x, y) => y >= ground(x) && y < ground(x) + 1, '#ffb0ea')
      for (const [cx, cy, size] of [[100, 71, 7], [134, 74, 10], [190, 71, 9], [222, 76, 6]] as const) {
        const crater = (x: number, y: number) => ((x - cx) / size) ** 2 + ((y - cy) / (size * .33)) ** 2 < 1
        p.fill(crater, '#3a1a70')
        p.fill((x, y) => crater(x, y) && !crater(x, y + 1) && y > cy, '#d98af0')
      }
    }
  },

  /** The deep sea: a whale, jellyfish and a school of fish. */
  abisal() {
    const r = dice(6)
    const bubbles = many(44, () => ({ x: r.whole(0, 239), at: r.next(), laps: r.pick([1, 1, 2]), size: r.next() }))
    const school = many(20, () => ({ x: r.whole(0, 44), y: r.whole(0, 13), at: r.next() }))
    const jellies = [
      { x: 132, y: 24, size: 11, body: '#ff5fa8', edge: '#ffb0d8', halo: '#7a2a8e', at: 0 },
      { x: 196, y: 30, size: 14, body: '#8a6bff', edge: '#d2c4ff', halo: '#3a2a9a', at: .4 },
      { x: 164, y: 50, size: 7, body: '#3df0d0', edge: '#c8fff2', halo: '#127a8e', at: .7 },
    ]
    return (p, t, frame) => {
      p.gradient((_, y) => y / 80, ['#0c6f9a', '#0a4a86', '#0b2c68', '#0a1748', '#070b2a'])
      for (let i = 0; i < 7; i++) {
        const from = 18 + i * 36 + 5 * sin(TURN * (t + i * .3)), light = .42 + .12 * sin(TURN * (t + i * .4))
        p.fill((x, y) => abs(x - from - y * .45) < 4 + y * .09 && (1 - y / 62) * light > threshold(x, y), '#3fc0d0')
      }
      // The whale.
      const wx = 58 + 6 * sin(TURN * t), wy = 20 + 2 * sin(TURN * t + 1), skin = '#0d3a78', wag = 2.5 * sin(TURN * t * 2)
      p.fill((x, y) => ((x - wx) / 27) ** 2 + ((y - wy) / 8.5) ** 2 < 1, skin)
      p.fill((x, y) => ((x - wx - 3) / 23) ** 2 + ((y - wy - 2.5) / 5.4) ** 2 < 1 && y > wy + 2, '#2a7ab4')
      for (let i = 0; i < 19; i++) p.box(wx - 22 - i, wy - 2 - wag * (i / 19) ** 2 - (6 - i * .25) / 2 + 1, 1, max(2, 9 - i * .42), skin)
      for (let i = 0; i < 8; i++) { p.box(wx - 41 - i * .7, wy - 3 - wag - i * .75, 3, 2, skin); p.box(wx - 41 - i * .7, wy - 2 - wag + i * .6, 3, 2, skin) }
      for (let i = 0; i < 9; i++) p.box(wx + 6 - i, wy + 6 + i * .7, 5, 1, skin)
      p.dot(wx + 19, wy + 1, '#d8fbff')
      for (let i = 0; i < 3; i++) p.box(wx + 9 + i, wy + 4 + i, 12 - i * 3, 1, '#6fc0e0')
      for (const f of school) {
        const x = (f.x + 190 - frame * 5 + W * 2) % W, y = 44 + f.y + 1.5 * sin(TURN * (t * 2 + f.at))
        p.box(x, y, 3, 1, '#ffd25a'); p.dot(x + 3, y - 1 + ((frame >> 1) % 2) * 2, '#ff9a3d')
      }
      for (const j of jellies) {
        const pulse = sin(TURN * (t * 2 + j.at)), top = j.y + 3 * sin(TURN * (t + j.at)), w = j.size * (1 + .1 * pulse), h = j.size * (.82 - .1 * pulse)
        const reach = (x: number, y: number) => ((x - j.x) / w) ** 2 + ((y - top) / h) ** 2
        p.glow(j.x, top, j.size * 2.2, j.halo, .75)
        for (let k = 0; k < 6; k++) {
          const long = floor(j.size * (k % 2 ? 1.7 : 2.3)), x = j.x - w * .7 + k * w * 1.4 / 5
          for (let i = 0; i < long; i++) p.dot(x + (.6 + i * .09) * sin(i * .42 - TURN * t * 2 + k), top + i, i < long * .6 ? j.body : j.halo)
        }
        p.fill((x, y) => reach(x, y) < 1 && y <= top + 1, j.body)
        p.fill((x, y) => reach(x, y) < 1 && reach(x, y) > .72 && y < top - 1, j.edge)
        p.fill((x, y) => hypot(x - j.x + w * .35, (y - top + h * .5) * 1.2) < j.size * .18, '#ffffff')
        p.fill((x, y) => reach(x, y) < 1 && y > top - 1 && y <= top + 1 && (x + j.x) % 4 < 2, j.edge)
      }
      for (const b of bubbles) {
        const y = 78 - ((b.at + t * b.laps) % 1) * 84, x = b.x + 2 * sin(TURN * (t * 2 + b.size))
        p.dot(x, y, '#bff6ff')
        if (b.size > .7) { p.dot(x + 1, y, '#bff6ff'); p.dot(x, y + 1, '#5fb8d8'); p.dot(x + 1, y + 1, '#5fb8d8') }
      }
      const floorAt = (x: number) => 66 + 2 * sin(x / 13) + sin(x / 5)
      p.fill((x, y) => y >= floorAt(x), '#1a1650'); p.fill((x, y) => y >= floorAt(x) && y < floorAt(x) + 1, '#5a45b0')
      for (const x of [104, 138, 182, 236, 60]) for (let i = 0; i < 16; i++) p.box(x + 1.8 * sin(TURN * t + i * .35 + x) * i / 16, 68 - i, 2, 1, i % 4 ? '#1fae8a' : '#7af0b8')
      for (const [x, h, color] of [[84, 13, '#ff6f6f'], [92, 9, '#ffb04f'], [118, 8, '#e055b8'], [150, 11, '#ff6f6f'], [212, 15, '#e055b8'], [223, 10, '#ffb04f'], [12, 12, '#e055b8']] as const)
        for (let k = -2; k < 3; k++) for (let i = 0; i < h - abs(k) * 2; i++) p.box(x + k * 3 + k * i * .12 + .8 * sin(TURN * t + i * .35 + x), 68 - i, 2, 1, color)
    }
  },

  /** Snowy mountains over a lake at sunset. */
  cordillera() {
    const ridge = (seed: number, base: number, height: number) => {
      const r = dice(seed), points: [number, number][] = []
      for (let x = -10, up = true; x < 262; x += r.whole(9, 19), up = !up) points.push([x, base - (up ? height * (.55 + .45 * r.next()) : height * .18 * r.next())])
      return many(W, (x) => {
        const i = points.findIndex((p) => p[0] > x), [ax, ay] = points[i - 1]!, [bx, by] = points[i]!
        return round(ay + (by - ay) * (x - ax) / (bx - ax) + (r.next() - .5) * 1.6)
      })
    }
    const ranges = [
      { top: ridge(3, 50, 28), snow: '#ffe6ee', shade: '#d09ad0', lit: '#a04a9c', dark: '#6b3490' },
      { top: ridge(12, 56, 24), snow: '#fff6fb', shade: '#b58ad0', lit: '#7a3a94', dark: '#43237a' },
    ]
    const shore = ridge(21, 60, 9), sunny = (x: number) => x >= 140 && x <= 206
    const clouds = [{ x: 0, y: 9, w: 26, moves: 0 }, { x: 27, y: 15, w: 16, moves: 1 }, { x: 12, y: 21, w: 20, moves: 1 }, { x: 36, y: 6, w: 10, moves: 0 }]
    return (p, t, frame) => {
      p.gradient((_, y) => y / 52, ['#2a1a6e', '#5a2a96', '#b03a94', '#f2596f', '#ff9455', '#ffd66e'])
      for (let i = 0; i < 26; i++) if (sin(TURN * (t * 2 + i * .37)) > -.3) p.dot((i * 67) % W, (i * 7) % 14, '#e8d8ff')
      p.glow(172, 34, 36, '#ffe08a', .75); p.disc(172, 34, 12, '#fff2b8'); p.disc(172, 34, 10, '#fffbe2')
      for (const c of clouds) for (let n = -1; n < 6; n++) for (let i = 0; i < c.w; i++) {
        const x = c.x + n * 48 + c.moves * frame + i
        p.dot(x, c.y, c.moves ? '#ffb0a0' : '#d978c0')
        if (i > 3 && i < c.w - 5) p.dot(x, c.y - 1, c.moves ? '#ffd0b0' : '#f09ac8')
      }
      for (const m of ranges) {
        const low = max(...m.top)
        m.top.forEach((top, x) => {
          const lit = m.top[min(W - 1, x + 2)]! > m.top[max(0, x - 2)]!
          for (let y = top; y < H; y++) p.dot(x, y, y - top < (low - top) * .42 + 1.6 * sin(x * 1.7) - 1 ? (lit ? m.snow : m.shade) : (lit ? m.lit : m.dark))
        })
      }
      p.gradient((_, y) => (y - 58) / 22, ['#ff9a6a', '#d24f86', '#6d2f92', '#2f1c66'], (_, y) => y >= 58)
      for (let y = 59; y < H; y += 2) {
        const w = 11 - (y - 58) * .25 + 2 * sin(y * 1.7 - TURN * t * 3)
        p.box(172 - w + 2 * sin(y * .9 + TURN * t * 2), y, 2 * w, 1, y < 68 ? '#fff0b0' : '#ffb46e')
      }
      for (let i = 0; i < 60; i++) { const y = 60 + (i * 11) % 19; if (sin(TURN * (t * 2 + i * .21)) > .1) p.box((i * 37) % W, y, 3 + i % 4, 1, y < 67 ? '#ffc58a' : '#a8509a') }
      shore.forEach((top, x) => { if (!sunny(x)) p.box(x, top, 1, max(0, 59 - top), '#2b1557') })
      for (let x = 0; x < W; x += 5) { // Pines.
        if (sunny(x)) continue
        const h = 7 + (x * 7) % 6
        for (let j = 0; j < h; j++) { const w = floor(j / 2); p.box(x - w + (x * 3) % 3, 60 - h + j - 4 * (x % 2), 1 + 2 * w - (w > 1 && j % 2 === 0 ? 2 : 0), 1, '#1c0e40') }
      }
      p.box(0, 58, W, 1, '#ffd9a0'); p.fill((x, y) => y === 58 && (x + (frame >> 1)) % 8 < 4, '#ff9a6a')
      for (const b of [{ x: 40, y: 14, at: 0, wing: 6 }, { x: 28, y: 20, at: .3, wing: 4 }, { x: 66, y: 22, at: .55, wing: 4 }]) {
        const x = (b.x + frame * 5) % W, y = b.y + 2 * sin(TURN * (t + b.at)), flap = sin(TURN * (t * 4 + b.at))
        for (let i = -b.wing; i <= b.wing; i++) p.dot(x + i, y - abs(i) * .45 * flap, '#170b36')
        p.dot(x, y + 1, '#170b36'); p.dot(x + 1, y, '#170b36')
      }
    }
  },

  /** A full stadium at night, with flags and confetti. */
  cancha() {
    const r = dice(9)
    const confetti = many(120, () => ({ x: r.whole(0, 239), at: r.next(), laps: r.pick([1, 1, 2]), color: r.pick(['#ffffff', '#ffffff', '#ff3b4d', '#ffd9dc']), turn: r.next() }))
    const crowd: { x: number; y: number; shirt: number; at: number }[] = []
    for (let y = 16; y < 58; y += 2) for (let x = 0; x < W; x += 2) crowd.push({ x, y, shirt: r.next(), at: r.next() })
    const roof = (x: number) => 24 - ((x - 120) / 120) ** 2 * 8, lamps = [22, 120, 218]
    return (p, t, frame) => {
      p.gradient((_, y) => y / 40, ['#0b0a24', '#1a1240', '#3b1650', '#7a1d4f'])
      for (let i = 0; i < 30; i++) p.dot((i * 53) % W, (i * 17) % 18, '#8a83c9')
      for (const x of lamps) { p.glow(x, 7, 30, '#6a4a90', .6); p.glow(x, 7, 18, '#e6c8e0', .7) }
      p.fill((x, y) => y >= roof(x), '#2a0f33'); p.fill((x, y) => y >= roof(x) && y < roof(x) + 1.5, '#f4e9f2')
      p.box(0, 40, W, 2, '#f4e9f2'); p.box(0, 42, W, 1, '#5b1a3a')
      for (const { x, y, shirt, at } of crowd) {
        if (y < roof(x) + 3 || (y > 37 && y < 44)) continue
        const jump = sin(TURN * (t * 4 + x / 40 + at * .15)) > .2 ? 1 : 0
        p.dot(x, y - jump, shirt < .4 ? '#ff3148' : shirt < .68 ? '#ffffff' : shirt < .86 ? '#c21f3c' : '#5a1f4a')
        p.dot(x + (shirt > .5 ? 1 : 0), y + 1 - jump, shirt < .4 ? '#8f1a3a' : shirt < .68 ? '#f0b8a0' : '#6d1434')
      }
      for (const x of lamps) {
        p.box(x - 1, 8, 2, 14, '#8a86a8'); p.box(x - 9, 2, 18, 8, '#3a3550')
        for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) p.box(x - 8 + i * 4 + (i > 1 ? 1 : 0), 3 + j * 3, 3, 2, ((frame >> 2) + i + j) % 9 ? '#fffbe6' : '#ffd9a0')
      }
      for (let k = 0; k < 14; k++) { // Smoke from a flare.
        const a = (k / 14 + t) % 1
        p.glow(180 + a * 16 + 4 * sin(k * 2 + TURN * t), 56 - a * 32, 4 + a * 9, k % 3 ? '#ff4b5c' : '#ff9aa0', .85 * (1 - a))
      }
      for (const [x, y, at] of [[92, 34, 0], [156, 32, .4], [208, 31, .7], [36, 32, .2]] as const) {
        p.line(x, y + 12, x, y - 10, '#e8dff0')
        for (let i = 0; i < 20; i++) {
          const wave = round(1.6 * sin(TURN * (t * 3 - i / 14 + at)) * min(1, i / 5))
          for (let j = 0; j < 12; j++) p.dot(x + 1 + i, y - 10 + j + wave, floor(j / 4) % 2 ? '#ffffff' : '#ff2740')
        }
      }
      p.box(0, 58, W, 5, '#f7f2fa'); for (let x = 0; x < W; x += 24) p.box(x, 58, 12, 5, '#e3142f')
      p.fill((_, y) => y >= 63, '#1f8a4c'); p.fill((x, y) => y >= 63 && floor((x - 120) / (y - 44) * 1.6 + 100) % 2 === 0, '#2aa75b')
      p.box(0, 63, W, 1, '#b9f5c9'); p.box(0, 71, W, 1, '#d8ffe2')
      p.fill((x, y) => x > 104 && x < 146 && y > 44 && y < 64 && ((x + y) % 4 === 0 || (x - y + 400) % 4 === 0), '#cfc3dc')
      p.box(103, 43, 2, 21, '#ffffff'); p.box(145, 43, 2, 21, '#ffffff'); p.box(103, 43, 44, 2, '#ffffff')
      for (const c of confetti) {
        const x = c.x + 3 * sin(TURN * (t * 2 + c.turn)), y = ((c.at + t * c.laps) % 1) * 88 - 4
        p.dot(x, y, c.color)
        if (sin(TURN * (t * 3 + c.turn)) > 0) p.dot(x + 1, y, c.color)
      }
    }
  },
}

const u16 = (n: number) => [n & 255, n >> 8]
/** The compression GIF uses, for 8-bit pixels. */
function lzw(pixels: number[]) {
  const CLEAR = 256, out: number[] = []
  let bits = 0, held = 0, size = 9, next = CLEAR + 2, seen = new Map<number, number>()
  const emit = (code: number) => { bits |= code << held; held += size; while (held >= 8) { out.push(bits & 255); bits >>>= 8; held -= 8 } }
  emit(CLEAR)
  let run = pixels[0]!
  for (const pixel of pixels.slice(1)) {
    const key = run * 256 + pixel, known = seen.get(key)
    if (known !== undefined) { run = known; continue }
    emit(run)
    if (next < 4096) {
      seen.set(key, next++)
      if (next - 1 === 1 << size && size < 12) size++
    } else { emit(CLEAR); seen = new Map(); next = CLEAR + 2; size = 9 }
    run = pixel
  }
  emit(run); emit(CLEAR + 1)
  if (held) out.push(bits & 255)
  return out
}
/** One palette for all the frames; each frame only stores the pixels that change. */
function gif(frames: Uint32Array[]) {
  const colors = [...new Set(frames.flatMap((f) => [...f]))], same = colors.length
  if (same > 255) throw new Error(`Demasiados colores: ${same}`)
  const at = new Map(colors.map((color, i) => [color, i]))
  const bytes = [...Buffer.from('GIF89a'), ...u16(W), ...u16(H), 0xf7, 0, 0]
  for (let i = 0; i < 256; i++) { const c = colors[i] ?? 0; bytes.push(c >> 16, (c >> 8) & 255, c & 255) }
  bytes.push(0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0) // Loops forever.
  frames.forEach((frame, n) => {
    const before = frames[n - 1]
    const data = lzw(Array.from(frame, (color, i) => (before?.[i] === color ? same : at.get(color)!)))
    bytes.push(0x21, 0xf9, 4, before ? 5 : 4, ...u16(FRAME_CS), same, 0, 0x2c, 0, 0, 0, 0, ...u16(W), ...u16(H), 0, 8)
    for (let i = 0; i < data.length; i += 255) { const part = data.slice(i, i + 255); bytes.push(part.length, ...part) }
    bytes.push(0)
  })
  return Buffer.from([...bytes, 0x3b])
}

const dir = new URL('../public/banners/', import.meta.url)
for (const [id, make] of Object.entries(SCENES)) {
  const scene = make()
  const file = gif(many(FRAMES, (i) => { const p = new Picture(); scene(p, i / FRAMES, i); return p.data }))
  await writeFile(new URL(id + '.gif', dir), file)
  console.log(id, Math.round(file.length / 1024) + ' KB')
}
