// Downloads Discord's sounds to public/sounds, which is not in the repository: they belong to Discord.
// Without them the app plays its own. Build again afterwards.
import { mkdirSync, writeFileSync } from 'node:fs'

const board = (id: number) => `https://cdn.discordapp.com/soundboard-sounds/${id}`
// The name in the address changes when Discord changes the sound.
const cue = (hash: string) => `https://discord.com/assets/${hash}.mp3`
const FILES = {
  'board-quack': board(1), 'board-airhorn': board(2), 'board-crickets': board(3),
  'board-clap': board(4), 'board-sad': board(5), 'board-drum': board(7),
  join: cue('b135ff6c8e091b43'), leave: cue('7b9a183742515fc2'),
  screenOn: cue('abe52a3c92953edb'), screenOff: cue('cbff07b5a83e0321'),
  mute: cue('2d3b4ba32c34c862'), unmute: cue('e74c4a06134a20e4'),
  message: cue('3ed22d14f3c30bc4'), ring: cue('c2a7111bb44b8da0'),
}

const dir = new URL('../public/sounds/', import.meta.url)
mkdirSync(dir, { recursive: true })
const results = await Promise.all(Object.entries(FILES).map(async ([name, url]) => {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) })
    if (!res.ok || !res.headers.get('content-type')?.startsWith('audio/')) throw new Error(`respuesta ${res.status}`)
    writeFileSync(new URL(name + '.mp3', dir), Buffer.from(await res.arrayBuffer()))
    return true
  } catch (e) {
    console.error(`${name}: no se pudo descargar (${e instanceof Error ? e.message : e}). Sonará el propio.`)
    return false
  }
}))
console.log(`${results.filter(Boolean).length} de ${results.length} sonidos en public/sounds. Ahora: npm run build`)
if (results.includes(false)) process.exitCode = 1
