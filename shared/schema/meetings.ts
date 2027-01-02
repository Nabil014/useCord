// What a room works with while people are in it, and what is left of a meeting.
import { z } from 'zod'
import type { Summary } from '../transcription.ts'
import { id } from './common.ts'

export const TOOLS = { notes: 'Notas', cards: 'Tablero', poll: 'Votación', board: 'Pizarra' }
export type Tool = keyof typeof TOOLS
/** Ways of meeting: how long, what about, and what each one opens. */
export const TEMPLATES = {
  daily: { name: 'Diaria', minutes: 15, topics: ['Qué hice y qué haré', 'Qué me bloquea', 'Quién ayuda a quién'], tools: ['notes'] },
  review: { name: 'Revisión técnica', minutes: 30, topics: ['El problema', 'Opciones', 'Decisión'], tools: ['notes', 'board'] },
  planning: { name: 'Planificación', minutes: 45, topics: ['Lo que quedó pendiente', 'Elegir qué hacemos', 'Quién y para cuándo'], tools: ['cards', 'notes'] },
  retro: { name: 'Retrospectiva', minutes: 30, topics: ['Cada quien escribe', 'Lo comentamos', 'Qué cambiamos'], tools: ['board'] },
  client: { name: 'Reunión con cliente', minutes: 30, topics: ['Qué necesita', 'Nuestra propuesta', 'Próximos pasos'], tools: ['notes'] },
} satisfies Record<string, { name: string; minutes: number; topics: string[]; tools: Tool[] }>
export type TemplateId = keyof typeof TEMPLATES

export const COLUMNS = { todo: 'Por hacer', doing: 'En curso', done: 'Hecho' }
export type Column = keyof typeof COLUMNS
export const MAX_CARDS = 300
export const MAX_NOTES = 20_000
export const TIMERS = [1, 5, 10]
/** What floats over the call, with the name of who sent it. */
export const CHEERS = ['👍', '👏', '❤️', '😂', '🎉', '😮', '🤔', '👀', '🙌', '🙏', '🔥', '💯', '✅', '❌', '☕', '👋']
/** How long a meeting you weren't in shows in your day. */
export const MISSED_MS = 7 * 86_400_000

const words = (max: number, empty: string) => z.string(empty).trim().min(1, empty).max(max, `Admite hasta ${max} caracteres.`)
export const startTemplate = z.object({ template: z.enum(Object.keys(TEMPLATES) as TemplateId[], 'Plantilla no válida.') })
export const setTopic = z.object({ topic: z.int().min(0).max(9) })
export const startTimer = z.object({ minutes: z.union(TIMERS.map((n) => z.literal(n)), 'Tiempo no válido.') })
export const newPoll = z.object({
  question: words(200, 'Escribe la pregunta.'),
  options: z.array(words(80, 'Escribe cada opción.')).min(2, 'Pon al menos dos opciones.').max(3, 'Caben hasta tres opciones.')
    .refine((all) => new Set(all.map((o) => o.toLowerCase())).size === all.length, 'Hay dos opciones iguales.'),
})
export const vote = z.object({ option: z.int().min(0).max(2) })
export const cheer = z.object({ emoji: z.enum(CHEERS, 'Emoji no válido.') })
/** `base` is the text you started from: what others wrote meanwhile is kept. */
export const notesChange = z.object({ base: z.string().max(MAX_NOTES), text: z.string().max(MAX_NOTES, `Las notas admiten hasta ${MAX_NOTES} caracteres.`) })
const column = z.enum(Object.keys(COLUMNS) as Column[], 'Columna no válida.')
const cardText = words(300, 'Escribe la tarjeta.')
export const newCard = z.object({ text: cardText, column: column.default('todo') })
export const cardChanges = z.object({ text: cardText, column }).partial()
export const newDecision = z.object({ text: words(500, 'Escribe qué se decidió.'), why: z.string().trim().max(500).default(''), discarded: z.string().trim().max(500).default('') })
export const newMeetingTask = z.object({ text: words(300, 'Escribe qué hay que hacer.'), to: id.nullable().default(null) })
export const assignTask = z.object({ to: id })
export const meetingPart = z.object({ id, part: id })

export interface Notes { text: string; version: number }
export interface Card { id: string; text: string; column: Column }
/** `votes` says what each person chose. Closed, it stays until the next one. */
export interface Poll { id: string; userId: string; question: string; options: string[]; votes: Record<string, number>; closed: boolean }
/** The meeting going on in a room. Times are in ms from now, because clocks differ. */
export interface LiveMeeting {
  id: string; template: TemplateId | null; topic: number
  /** Since the template started. */
  elapsed: number
  timer: { left: number; total: number } | null
  poll: Poll | null
}
export interface MeetingTask { id: string; text: string; userId: string | null; done: boolean }
export interface Decision { id: string; meetingId: string; text: string; why: string; discarded: string; created: number; userId: string }
export interface MeetingBrief {
  id: string; channelId: string | null; place: string; title: string; started: number; ended: number
  people: string[]; decisions: number; tasks: number
  /** How many of them are yours and still to do. */
  mine: number
  attended: boolean; seen: boolean
}
/** What is left of a meeting. */
export interface Meeting extends Omit<MeetingBrief, 'decisions' | 'tasks'> {
  summary: Summary | null; notes: string; board: unknown[] | null
  decisions: Decision[]; tasks: MeetingTask[]; files: string[]
  /** When its summary was sent to who was there. */
  sent: number | null
  /** You were there or you run the room: you can correct it. */
  editable: boolean
}
/** What a room has on the table. */
export interface RoomWork { live: LiveMeeting | null; notes: Notes; cards: Card[]; pending: MeetingTask[]; past: MeetingBrief[] }
/** A decision with where and among whom it was made. */
export interface LoggedDecision extends Decision { place: string; people: string[] }

export type MeetingEvent =
  | { t: 'meeting'; channelId: string; live: LiveMeeting | null }
  | { t: 'notes'; channelId: string; notes: Notes }
  | { t: 'cards'; channelId: string; cards: Card[] }
  /** Someone reacts in the room you are in. */
  | { t: 'reaction'; channelId: string; userId: string; emoji: string }
  /** It ended, and you were in it. `by`: who ended it for everyone. `kept`: there is something to read. */
  | { t: 'meeting-over'; id: string; channelId: string; title: string; kept: boolean; by: string | null }
  /** What is left of it changed. */
  | { t: 'meeting-saved'; id: string; channelId: string }
  | { t: 'meeting-sent'; id: string; title: string; by: string }
