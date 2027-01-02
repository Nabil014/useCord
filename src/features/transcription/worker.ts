// Recognition, away from the page's thread: tinyasr in WebAssembly, one session per stretch of speech.
// The calls follow the demo of dkaraush/tinyasr (Apache 2.0).
import type { EngineEvent } from './sentences.ts'

export type ToWorker =
  | { type: 'init'; wasm: ArrayBuffer; model: ArrayBuffer; vad: ArrayBuffer; title: string; description: string }
  /** 16 kHz mono. */
  | { type: 'audio'; pcm: Float32Array }
  /** The microphone closed: whatever is left is final. */
  | { type: 'finish' }
export type FromWorker =
  | { type: 'ready' }
  /** `heard` is how many seconds of this session have been processed; word times count from its start. */
  | { type: 'events'; events: EngineEvent[]; heard: number }
  | { type: 'finished' }
  | { type: 'error'; message: string }

// The library's exports: plain numbers in and out.
type Engine = Record<string, (...args: number[]) => number> & { memory: WebAssembly.Memory }

/** Width of the search. Wider than the demo's 1: slower, but "pull request" and the names come out right. */
const BEAM = 4

let x: Engine, models = 0, session = 0, samples = 0
let context = { title: '', description: '' }
const post = (message: FromWorker) => postMessage(message)

const bytes = () => new Uint8Array(x.memory.buffer) // A new view each time: the memory grows.
function put(data: Uint8Array): [number, number] {
  const at = x.tinyasr_alloc!(data.length)
  bytes().set(data, at)
  return [at, data.length]
}
const cstr = (text: string) => put(new TextEncoder().encode(text + '\0'))
const free = ([at, n]: [number, number]) => { x.tinyasr_dealloc!(at, n) }
function str(at: number) {
  if (!at) return ''
  const memory = bytes()
  let end = at
  while (memory[end]) end++
  return new TextDecoder().decode(memory.slice(at, end))
}

function load(model: ArrayBuffer, vad: ArrayBuffer) {
  const m = put(new Uint8Array(model)), v = put(new Uint8Array(vad)), err = x.tinyasr_alloc!(256)
  bytes()[err] = 0
  const loaded = x.tinyasr_load!(m[0], m[1], v[0], v[1], err, 256)
  const why = str(err)
  free(m); free(v); free([err, 256])
  if (!loaded) throw new Error(why || 'No se pudo cargar el modelo.')
  return loaded
}

function start() {
  const lang = cstr('es'), err = x.tinyasr_alloc!(512)
  bytes()[err] = 0
  const made = x.tinyasr_session_new!(models, lang[0], x.tinyasr_clock!(), BEAM, 0, err, 512)
  const why = str(err)
  free(lang); free([err, 512])
  if (!made) throw new Error(why || 'No se pudo empezar a transcribir.')
  const title = cstr(context.title), description = cstr(context.description)
  x.tinyasr_session_set_context!(made, title[0], description[0], 0, 0)
  free(title); free(description)
  session = made
  samples = 0
}

const report = (at: number) => post({ type: 'events', events: JSON.parse(str(at)) as EngineEvent[], heard: samples / 16000 })

onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  try {
    if (data.type === 'init') {
      const { instance } = await WebAssembly.instantiate(data.wasm, { env: { now: () => performance.now() / 1000 } })
      x = instance.exports as unknown as Engine
      models = load(data.model, data.vad)
      context = { title: data.title, description: data.description }
      post({ type: 'ready' })
    } else if (data.type === 'audio') {
      if (!models) return
      if (!session) start()
      samples += data.pcm.length
      const at = x.tinyasr_alloc!(data.pcm.length * 4)
      new Float32Array(x.memory.buffer, at, data.pcm.length).set(data.pcm)
      const events = x.tinyasr_session_push!(session, at, data.pcm.length)
      report(events)
      x.tinyasr_dealloc!(at, data.pcm.length * 4)
    } else {
      if (session) {
        report(x.tinyasr_session_finish!(session))
        x.tinyasr_session_free!(session)
        session = 0
      }
      post({ type: 'finished' })
    }
  } catch (e) {
    post({ type: 'error', message: e instanceof Error ? e.message : String(e) })
  }
}
