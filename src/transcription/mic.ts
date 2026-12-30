// The call's own microphone track, as 16 kHz mono pieces of 40 ms, which is what the model listens to.
// The resampler comes from the demo of dkaraush/tinyasr (Apache 2.0): a 16 kHz AudioContext is silent on some setups.
const RESAMPLE = `registerProcessor('to16k', class extends AudioWorkletProcessor {
  constructor() { super(); this.r = sampleRate / 16000; this.t = 0; this.p = 0; this.q = 0; this.o = [] }
  process(inputs) {
    const c = inputs[0][0]
    if (!c) return true
    const r = this.r, n = c.length, x = new Float32Array(n)
    for (let j = 0; j < n; j++) x[j] = r >= 2 ? ((j > 0 ? c[j - 1] : this.p) + c[j] + (j + 1 < n ? c[j + 1] : c[j])) / 3 : c[j]
    let t = this.t
    while (t < n - 1) {
      const k = Math.floor(t), f = t - k, a = k < 0 ? this.q : x[k]
      this.o.push(a + (x[k + 1] - a) * f)
      t += r
    }
    this.t = t - n; this.p = c[n - 1]; this.q = x[n - 1]
    if (this.o.length >= 640) {
      const out = Float32Array.from(this.o)
      this.o = []
      this.port.postMessage(out, [out.buffer])
    }
    return true
  }
})`

/** Listens to the track until the returned function is called. The track itself is left alone. */
export function listen(track: MediaStreamTrack, onPiece: (pcm: Float32Array) => void, onError: (e: unknown) => void) {
  const context = new AudioContext()
  let stopped = false
  const url = URL.createObjectURL(new Blob([RESAMPLE], { type: 'text/javascript' }))
  context.audioWorklet.addModule(url).then(async () => {
    if (stopped) return
    const node = new AudioWorkletNode(context, 'to16k')
    node.port.onmessage = (e) => { if (!stopped) onPiece(e.data as Float32Array) }
    context.createMediaStreamSource(new MediaStream([track])).connect(node)
    if (context.state === 'suspended') await context.resume()
  }).catch(onError).finally(() => URL.revokeObjectURL(url))
  return () => {
    stopped = true
    context.close()
  }
}
