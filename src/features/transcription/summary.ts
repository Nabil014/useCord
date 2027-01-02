// Summaries written by the model Chrome carries (Gemini Nano), on this computer. Free, and the text stays here.
import type { Summary } from '../../../shared/transcription.ts'
import { api } from '../../lib/api.ts'
import { merge, pieces } from './summaryText.ts'

/** The part of Chrome's Prompt API used here: TypeScript doesn't know it yet. */
interface Model {
  availability: (options: object) => Promise<'unavailable' | 'downloadable' | 'downloading' | 'available'>
  create: (options: object) => Promise<{ prompt: (text: string, options: object) => Promise<string>; destroy: () => void }>
}
const model = () => (globalThis as { LanguageModel?: Model }).LanguageModel
const spanish = { expectedInputs: [{ type: 'text', languages: ['es'] }], expectedOutputs: [{ type: 'text', languages: ['es'] }] }

/** Whether this browser can write one: `ready` right away, `download` after Chrome fetches its model. */
export async function support(): Promise<'ready' | 'download' | 'no'> {
  const state = await model()?.availability(spanish).catch(() => 'unavailable' as const)
  return state === 'available' ? 'ready' : state === 'downloadable' || state === 'downloading' ? 'download' : 'no'
}

const list = { type: 'array', items: { type: 'string' } }
const SHAPE = {
  type: 'object', additionalProperties: false, required: ['resumen', 'decisiones', 'tareas', 'pendientes'],
  properties: { resumen: { type: 'string' }, decisiones: list, tareas: list, pendientes: list },
}
const ROLE = `Resumes reuniones de un equipo, en español. Usa solo lo que se dice; no inventes nombres, fechas ni acuerdos.
La transcripción la escribió un programa y puede tener palabras mal oídas. Las líneas con ★ son las que el equipo marcó como importantes.
"resumen": de qué se habló, en dos o tres frases. "decisiones": lo que se acordó. "tareas": quién hará qué y para cuándo. "pendientes": lo que quedó sin decidir.
Si de un apartado no hay nada, deja la lista vacía.`

async function write(fileId: string, onDownload?: (part: number) => void) {
  const res = await fetch('/api/files/' + fileId)
  if (!res.ok) throw new Error('No se pudo leer la transcripción.')
  const parts: Summary[] = []
  for (const text of pieces(await res.text())) {
    // One session for each piece: what it read before would take up its room.
    const session = await model()!.create({
      ...spanish, initialPrompts: [{ role: 'system', content: ROLE }],
      monitor: (m: EventTarget) => m.addEventListener('downloadprogress', (e) => onDownload?.((e as ProgressEvent).loaded)),
    })
    try { parts.push(JSON.parse(await session.prompt('Resume esta reunión:\n' + text, { responseConstraint: SHAPE })) as Summary) } finally { session.destroy() }
  }
  if (!parts.length) throw new Error('No hay nada que resumir.')
  await api(`/files/${fileId}/summary`, { method: 'POST', body: merge(parts) })
}

const running = new Map<string, Promise<void>>()
const listeners = new Set<(fileId: string) => void>()

/** Told when one is started here, or when anyone saves one. */
export function onSummary(listener: (fileId: string) => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export const summaryChanged = (fileId: string) => { for (const listener of listeners) listener(fileId) }
export const summarizing = (fileId: string) => running.get(fileId)

/** Writes and saves it. Asked twice at once, it is written once. */
export function summarize(fileId: string, onDownload?: (part: number) => void) {
  let work = running.get(fileId)
  if (!work) {
    work = write(fileId, onDownload).finally(() => { running.delete(fileId); summaryChanged(fileId) })
    running.set(fileId, work)
    summaryChanged(fileId)
  }
  return work
}
