// The soundboard's audio. The fixed ones are files from `npm run sounds` or, without them, made here;
// the ones people add come from the server.
import { BOARD, MAX_SOUND_SECONDS, type BoardId } from '../../../../shared/schema.ts'
import { soundFile } from '../../../lib/sounds.ts'

type Ctx = BaseAudioContext
/** A note that starts and ends in silence; `to` makes it slide. */
function tone(c: Ctx, at: number, length: number, from: number, { to = from, type = 'sine' as OscillatorType, gain = 0.4 } = {}) {
  const note = c.createOscillator(), volume = c.createGain()
  note.type = type
  note.frequency.setValueAtTime(from, at)
  note.frequency.exponentialRampToValueAtTime(to, at + length)
  volume.gain.setValueAtTime(0, at)
  volume.gain.linearRampToValueAtTime(gain, at + 0.01)
  volume.gain.exponentialRampToValueAtTime(0.001, at + length)
  note.connect(volume).connect(c.destination)
  note.start(at)
  note.stop(at + length)
}
function noise(c: Ctx, at: number, length: number, frequency: number, { type = 'bandpass' as BiquadFilterType, gain = 0.4 } = {}) {
  const buffer = c.createBuffer(1, Math.ceil(c.sampleRate * length), c.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  const source = c.createBufferSource(), filter = c.createBiquadFilter(), volume = c.createGain()
  source.buffer = buffer
  filter.type = type
  filter.frequency.value = frequency
  volume.gain.setValueAtTime(gain, at)
  volume.gain.exponentialRampToValueAtTime(0.001, at + length)
  source.connect(filter).connect(volume).connect(c.destination)
  source.start(at)
}
const RECIPES: Record<BoardId, { seconds: number; make: (c: Ctx) => void }> = {
  quack: { seconds: 0.5, make: (c) => {
    for (const at of [0, 0.22]) tone(c, at, 0.18, 620, { to: 330, type: 'sawtooth', gain: 0.3 })
  } },
  airhorn: { seconds: 1.4, make: (c) => {
    for (const f of [466, 470, 587]) for (const [at, length] of [[0, 0.15], [0.2, 0.15], [0.4, 0.9]] as const) tone(c, at, length, f, { type: 'sawtooth', gain: 0.2 })
  } },
  tada: { seconds: 1.5, make: (c) => {
    for (const f of [392, 494, 587]) tone(c, 0, 0.18, f, { type: 'triangle', gain: 0.25 })
    for (const f of [523, 659, 784, 1047]) tone(c, 0.2, 1.2, f, { type: 'triangle', gain: 0.22 })
  } },
  clap: { seconds: 2.6, make: (c) => {
    for (let i = 0; i < 90; i++) noise(c, Math.random() * 2.4, 0.06, 900 + Math.random() * 1400, { gain: 0.15 + Math.random() * 0.4 })
  } },
  drum: { seconds: 1.6, make: (c) => {
    for (const at of [0, 0.2]) { tone(c, at, 0.18, 190, { to: 70, gain: 0.8 }); noise(c, at, 0.08, 1200, { gain: 0.3 }) }
    tone(c, 0.5, 0.2, 110, { to: 45, gain: 0.8 })
    noise(c, 0.5, 1, 6000, { type: 'highpass', gain: 0.35 })
  } },
  sad: { seconds: 2.4, make: (c) => {
    for (const [i, f] of [311, 294, 277].entries()) tone(c, i * 0.36, 0.38, f, { type: 'sawtooth', gain: 0.25 })
    tone(c, 1.08, 1.2, 262, { to: 208, type: 'sawtooth', gain: 0.25 })
  } },
  crickets: { seconds: 2.6, make: (c) => {
    for (let burst = 0; burst < 3; burst++) for (let i = 0; i < 6; i++) tone(c, burst * 0.85 + i * 0.07, 0.05, 4400, { gain: 0.25 })
  } },
  wrong: { seconds: 0.9, make: (c) => {
    for (const f of [116, 123]) for (const [at, length] of [[0, 0.22], [0.27, 0.6]] as const) tone(c, at, length, f, { type: 'square', gain: 0.25 })
  } },
  bell: { seconds: 2.5, make: (c) => {
    for (const [i, f] of [880, 1760, 2637, 3520].entries()) tone(c, 0, 2.4 / (i + 1), f, { gain: 0.35 / (i + 1) })
  } },
  laser: { seconds: 0.8, make: (c) => {
    for (const at of [0, 0.2, 0.4]) tone(c, at, 0.18, 2000, { to: 180, type: 'square', gain: 0.18 })
  } },
}

export const boardVolume = () => Number(localStorage.boardVolume ?? 60)

let context: AudioContext | undefined, out: AudioNode
const player = () => {
  if (!context) {
    context = new AudioContext()
    out = context.createDynamicsCompressor() // Many at once are not louder than the call.
    out.connect(context.destination)
  }
  return context
}
const loaded = new Map<string, Promise<AudioBuffer>>()
function load(id: string) {
  let sound = loaded.get(id)
  if (!sound) {
    sound = (async () => {
      if (id in BOARD) {
        const file = await soundFile('board-' + id, player())
        if (file) return file
        const { seconds, make } = RECIPES[id as BoardId]
        const c = new OfflineAudioContext(1, Math.ceil(44_100 * seconds), 44_100)
        make(c)
        const buffer = await c.startRendering(), data = buffer.getChannelData(0)
        const peak = data.reduce((most, v) => Math.max(most, Math.abs(v)), 0)
        for (let i = 0; i < data.length; i++) data[i]! *= 0.8 / peak // All equally loud.
        return buffer
      }
      const res = await fetch('/api/sounds/' + id)
      if (!res.ok) throw new Error('No se pudo cargar el sonido.')
      return player().decodeAudioData(await res.arrayBuffer())
    })()
    loaded.set(id, sound)
    sound.catch(() => loaded.delete(id)) // Try again the next time.
  }
  return sound
}

/** How long it sounds. */
export const boardSeconds = async (id: string) => Math.min((await load(id)).duration, MAX_SOUND_SECONDS)

/** The volume goes from 0 to 1. `wanted` is asked again once it has loaded: the person may have left. */
export async function playBoard(id: string, volume: number, wanted: () => boolean) {
  if (!volume) return
  const c = player()
  c.resume().catch(() => {})
  const buffer = await load(id)
  if (!wanted() || c.state !== 'running') return
  // The speaker chosen for the call, where the browser allows it.
  const speaker = localStorage.audiooutput
  if (speaker) await (c as AudioContext & { setSinkId?: (id: string) => Promise<void> }).setSinkId?.(speaker).catch(() => {})
  const source = c.createBufferSource(), gain = c.createGain()
  source.buffer = buffer
  gain.gain.value = volume
  source.connect(gain).connect(out)
  source.start(0, 0, MAX_SOUND_SECONDS)
  playing.add(source)
  source.onended = () => playing.delete(source)
  dispatchEvent(new CustomEvent('usecord:sound', { detail: 'board' })) // The browser tests listen.
}
const playing = new Set<AudioBufferSourceNode>()
export const stopBoard = () => { for (const source of playing) source.stop() }

/** How long a file lasts, or an error if the browser can't play it. */
export const secondsOf = async (file: File) => (await player().decodeAudioData(await file.arrayBuffer()).catch(() => {
  throw new Error('No se pudo leer ese audio. Prueba con un MP3, WAV u OGG.')
})).duration
