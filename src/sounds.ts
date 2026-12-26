// Short tones made in the browser: no audio files. They go up for something that
// starts and down for something that ends.
const SOUNDS = {
  join: [523, 784], leave: [784, 523],
  screenOn: [440, 659, 880], screenOff: [880, 659, 440],
  mute: [392, 294], unmute: [294, 392],
  message: [880, 1175],
  ring: [659, 880, 659, 880],
} satisfies Record<string, number[]>
export type Sound = keyof typeof SOUNDS

export const soundsOn = () => localStorage.sounds !== '0'
export const setSounds = (on: boolean) => { localStorage.sounds = on ? '1' : '0' }

const STEP = 0.09
const last: Partial<Record<Sound, number>> = {}
let context: AudioContext | undefined

export function play(name: Sound) {
  // Twenty people arriving at once are one sound, not twenty.
  if (!soundsOn() || Date.now() - (last[name] ?? 0) < 400) return
  last[name] = Date.now()
  dispatchEvent(new CustomEvent('usecord:sound', { detail: name })) // The browser tests listen.
  context ??= new AudioContext()
  context.resume().catch(() => {}) // Blocked until the person has clicked something.
  if (context.state !== 'running') return // Otherwise they would all sound together later.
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
