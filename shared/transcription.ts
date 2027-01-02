// Calls put into text: what the browser, the server and the download script agree on.
import { z } from 'zod'

/** The commit of dkaraush/tinyasr (Apache 2.0) the engine and the models come from, and each file's SHA-256. */
export const TINYASR_COMMIT = 'c2e03f26442ab2e4b9e14c3919a85eede2f86d84'
export const TINYASR_FILES = {
  'web/tinyasr.wasm': 'feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7',
  'web/tinyasr-relaxed.wasm': '02f5b68c069a71596817992adfdfeb1657e979b39fdb9463c48ecbef7acf1e1d',
  'models/en-es-it-pt.tzf.gz': '7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20',
  'models/silero_vad.onnx.gz': '4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13',
}
export type TinyasrFile = keyof typeof TINYASR_FILES
/** Where the server offers them. */
export const TINYASR_PATH = '/transcripcion'

/** Marks the file of a finished transcript, so the chat shows it as one. */
export const TRANSCRIPT_MIME = 'text/vnd.usecord.transcript'
export const MAX_LINE = 2000
export const MAX_LINES = 5000

export const transcriptLine = z.object({
  text: z.string().trim().min(1, 'No hay nada que anotar.').max(MAX_LINE),
  /** How long ago it was said, in ms: the words are ready a little later. */
  ago: z.number().int().min(0).max(600_000).default(0),
})

/** A sentence or a moment marked as important, `at` ms after the transcript started. */
export interface LiveLine { userId: string; at: number; text: string }
export interface Mark { userId: string; at: number }
/** What has been said and marked so far, for whoever opens the call later. */
export interface LiveTranscript { elapsed: number; lines: LiveLine[]; marks: Mark[] }
/** Sent only to the people in the call, while it lasts. */
export type TranscriptEvent =
  | { t: 'transcript-line'; channelId: string; transcript: string; line: LiveLine }
  | { t: 'transcript-mark'; channelId: string; transcript: string; mark: Mark }
  /** The message is in the chat, or nothing was said and there is none. */
  | { t: 'transcript-done'; channelId: string; transcript: string; empty: boolean; file?: string }

const points = z.array(z.string().trim().min(1).max(500)).max(60)
/** A transcript in short, written by the browser of someone who can see it. */
export const summary = z.object({ resumen: z.string().trim().min(1).max(4000), decisiones: points, tareas: points, pendientes: points })
export type Summary = z.infer<typeof summary>
/** What the server has for a transcript, and whose browser wrote it. */
export interface SavedSummary { summary: Summary | null; by?: string }
/** Sent to whoever can see the chat. */
export interface SummaryEvent { t: 'summary'; channelId: string; file: string }

/** A transcript being taken in a room: who started it. */
export interface Transcribing { id: string; by: string }
