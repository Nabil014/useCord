// Loads the engine and the model (once: the browser keeps them) and turns audio into sentences.
import { TINYASR_FILES, TINYASR_PATH, type TinyasrFile } from '../../../shared/transcription.ts'
import { createSentences } from './sentences.ts'
import { contextText, type Context } from './words.ts'
import type { FromWorker, ToWorker } from './worker.ts'

export interface Engine {
  hear: (pcm: Float32Array) => void
  /** The microphone closed. */
  pause: () => void
  /** Writes what is left and lets go of the memory. */
  close: () => void
}

interface Events {
  /** `ago` is how long ago it was said, in ms. */
  onSentence: (text: string, ago: number) => void
  /** The sentence being said, word by word. */
  onDraft: (text: string) => void
  onError: (message: string) => void
}

async function file(name: TinyasrFile) {
  // The hash in the address: a new version is downloaded again.
  const res = await fetch(`${TINYASR_PATH}/${name}?v=${TINYASR_FILES[name].slice(0, 12)}`)
  if (!res.ok) throw new Error('No se pudo descargar el motor de transcripción.')
  const data = await res.arrayBuffer()
  const start = new Uint8Array(data, 0, 2)
  if (start[0] !== 0x1f || start[1] !== 0x8b) return data // Already unpacked on the way.
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}

// The smallest module that uses relaxed SIMD: the faster build where the browser has it.
const RELAXED = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 15, 1, 13, 0, 65, 1, 253, 15, 65, 2, 253, 15, 253, 128, 2, 11])

export async function loadEngine(context: Context, { onSentence, onDraft, onError }: Events): Promise<Engine> {
  const [wasm, model, vad] = await Promise.all([
    file(WebAssembly.validate(RELAXED) ? 'web/tinyasr-relaxed.wasm' : 'web/tinyasr.wasm'),
    file('models/en-es-it-pt.tzf.gz'),
    file('models/silero_vad.onnx.gz'),
  ])
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const send = (message: ToWorker, transfer: Transferable[] = []) => worker.postMessage(message, transfer)
  let heard = 0, closed = false
  const sentences = createSentences(({ text, start }) => onSentence(text, Math.max(0, Math.round((heard - start) * 1000))))

  await new Promise<void>((ready, fail) => {
    worker.onerror = () => fail(new Error('No se pudo arrancar la transcripción.'))
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (data.type === 'ready') return ready()
      if (data.type === 'events') { heard = data.heard; sentences.add(data.events); onDraft(sentences.current()) }
      if (data.type === 'finished') { sentences.flush(); onDraft(''); if (closed) worker.terminate() }
      if (data.type === 'error') { fail(new Error(data.message)); onError(data.message) }
    }
    send({ type: 'init', wasm, model, vad, ...contextText(context) }, [wasm, model, vad])
  }).catch((e) => { worker.terminate(); throw e })

  return {
    hear: (pcm) => { if (!closed) send({ type: 'audio', pcm }, [pcm.buffer]) },
    pause: () => { if (!closed) send({ type: 'finish' }) },
    close: () => {
      if (closed) return
      send({ type: 'finish' })
      closed = true
      setTimeout(() => worker.terminate(), 10_000) // If it never answers.
    },
  }
}
