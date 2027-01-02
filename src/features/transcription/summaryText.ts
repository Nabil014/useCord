// What the model reads of a transcript, in pieces it can take, and how their summaries are joined.
import type { Summary } from '../../../shared/transcription.ts'

/** Characters the model takes at once, with room left for the question and the answer. */
export const PIECE = 12_000

/** Only what was said: not the header, and the marked moments once. Long ones come in several pieces. */
export function pieces(transcript: string, max = PIECE) {
  const all = transcript.split('\n')
  const lines = all.slice(all.indexOf('Todo lo que se dijo') + 1).filter((l) => /^(★ )?\[/.test(l)).map((l) => l.replace(/\[[\d:]+\] /, ''))
  const out: string[] = []
  for (const line of lines) {
    const last = out.at(-1)
    if (last !== undefined && last.length + line.length < max) out[out.length - 1] = `${last}\n${line}`
    else out.push(line.slice(0, max))
  }
  return out
}

export function merge(parts: Summary[]): Summary {
  const all = (key: 'decisiones' | 'tareas' | 'pendientes') => [...new Set(parts.flatMap((p) => p[key].map((t) => t.trim().slice(0, 500)).filter(Boolean)))].slice(0, 60)
  return { resumen: parts.map((p) => p.resumen.trim()).join(' ').slice(0, 4000), decisiones: all('decisiones'), tareas: all('tareas'), pendientes: all('pendientes') }
}
