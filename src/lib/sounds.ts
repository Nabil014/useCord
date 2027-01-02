// The app's notices: the files that `npm run sounds` downloads or, without them, short tones made
// here. The tones go up for something that starts and down for something that ends.
const SOUNDS = {
  join: [523, 784], leave: [784, 523],
  screenOn: [440, 659, 880], screenOff: [880, 659, 440],
  mute: [392, 294], unmute: [294, 392],
  message: [880, 1175],
  timeUp: [880, 880, 1175],
  ring: [659, 880, 659, 880],
} satisfies Record<string, number[]>
export type Sound = keyof typeof SOUNDS

export const soundsOn = () => localStorage.sounds !== '0'
export const setSounds = (on: boolean) => { localStorage.sounds = on ? '1' : '0' }

const STEP = 0.09
const last: Partial<Record<Sound, number>> = {}
let context: AudioContext | undefined

/** A downloaded sound, or null if this installation doesn't have it. */
export async function soundFile(name: string, c: BaseAudioContext) {
  try {
    const res = await fetch(`/sounds/${name}.mp3`)
    // Without the file, the server answers with the page.
    if (!res.ok || !res.headers.get('content-type')?.startsWith('audio/')) return null
    return await c.decodeAudioData(await res.arrayBuffer())
  } catch { return null }
}
const files: Partial<Record<Sound, Promise<AudioBuffer | null>>> = {}
let ringing: AudioBufferSourceNode | undefined, calls = 0
/** The call was answered or ignored. */
export const stopRing = () => { calls++; ringing?.stop() }

export function play(name: Sound) {
  // Twenty people arriving at once are one sound, not twenty.
  if (!soundsOn() || Date.now() - (last[name] ?? 0) < 400) return
  last[name] = Date.now()
  dispatchEvent(new CustomEvent('usecord:sound', { detail: name })) // The browser tests listen.
  context ??= new AudioContext()
  context.resume().catch(() => {}) // Blocked until the person has clicked something.
  if (context.state !== 'running') return // Otherwise they would all sound together later.
  const c = context, call = calls
  ;(files[name] ??= soundFile(name, c)).then((file) => {
    if (name === 'ring' && (call !== calls || ringing)) return // Stopped meanwhile, or still sounding.
    if (!file) return tones(c, name)
    const source = c.createBufferSource(), volume = c.createGain()
    source.buffer = file
    volume.gain.value = 0.4
    source.connect(volume).connect(c.destination)
    if (name === 'ring') {
      ringing = source
      source.onended = () => { ringing = undefined }
    }
    source.start()
  })
}

function tones(context: AudioContext, name: Sound) {
  const start = context.currentTime
  for (const [i, frequency] of SOUNDS[name].entries()) {
    const tone = context.createOscillator(), volume = context.createGain()
    const at = start + i * STEP
    tone.frequency.value = frequency
    // Soft attack and release, so it doesn't click.
    volume.gain.setValueAtTime(0, at)
    volume.gain.linearRampToValueAtTime(0.12, at + 0.015)
    volume.gain.exponentialRampToValueAtTime(0.001, at + STEP * 1.6)
    tone.connect(volume).connect(context.destination)
    tone.start(at)
    tone.stop(at + STEP * 1.6)
  }
}
