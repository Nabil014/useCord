// What someone needs from another person, and what each one has left to do.
import { z } from 'zod'
import { id } from './common.ts'

export const REQUEST_KINDS = { review: 'Revisión', question: 'Duda', blocker: 'Bloqueo' }
export type RequestKind = keyof typeof REQUEST_KINDS
/** Each one may ask for this many things at a time, and have this many things to do. */
export const MAX_OPEN_REQUESTS = 100
export const MAX_OPEN_TASKS = 500
/** «En 15 min»: how long until both are reminded. */
export const LATER_MS = 15 * 60_000
/** What is finished still shows for a while. */
export const RECENT_MS = 7 * 86_400_000

const words = z.string('Escribe algo.').trim().min(1, 'Escribe algo.').max(1000, 'Admite hasta 1000 caracteres.')
const link = z.url({ protocol: /^https?$/, error: 'El enlace debe empezar por https://' }).max(500, 'El enlace es demasiado largo.')
export const newRequest = z.object({
  kind: z.enum(Object.keys(REQUEST_KINDS) as RequestKind[], 'Tipo de pedido no válido.'),
  to: id, text: words, link: link.nullable().default(null),
  /** To talk about it in 15 minutes: both are reminded. */
  later: z.boolean().default(false),
})
/** Ringing, bringing them to your room, going to theirs, or asking to be let in. About a `request` that exists, or a new one with `text`. */
export const talk = z.object({
  how: z.enum(['call', 'invite', 'join', 'knock'], 'Acción no válida.'), to: id, request: id.optional(),
  kind: z.enum(['question', 'blocker'], 'Tipo de pedido no válido.').default('question'), text: words.optional(),
})
export type TalkHow = z.infer<typeof talk>['how']
export const door = z.object({ user: id, open: z.boolean() })
/** `reply` passes the turn to the other one. Only the one asked can review or put it off. */
export const requestAction = z.discriminatedUnion('action', [
  z.object({ action: z.literal('reply'), text: words }),
  z.object({ action: z.literal('changes'), text: words }),
  z.object({ action: z.enum(['start', 'approve', 'later', 'resolve']) }),
], 'Acción no válida.')
export type RequestAction = z.input<typeof requestAction>

export type RequestStatus = 'waiting' | 'reviewing' | 'answered' | 'changes' | 'approved' | 'done'
export interface HelpRequest {
  id: string; kind: RequestKind
  /** Names too: whoever left the team is no longer among the members. */
  from: string; fromName: string; to: string; toName: string
  text: string; link: string | null; status: RequestStatus
  created: number; updated: number
  /** When both agreed to look at it, if they put it off. */
  later: number | null
  /** The last time someone tried to talk about it. */
  called: number | null
  replies: { userId: string; text: string; created: number }[]
}
/** Who has to do something now. */
export const turnOf = (r: Pick<HelpRequest, 'status' | 'from' | 'to'>) =>
  r.status === 'done' ? null : r.status === 'waiting' || r.status === 'reviewing' ? r.to : r.from

/** A day as `2027-01-31`, without an hour: it is the same day for everyone. */
const day = z.iso.date('Fecha no válida.')
const what = z.string('Escribe qué hay que hacer.').trim().min(1, 'Escribe qué hay que hacer.').max(300, 'Admite hasta 300 caracteres.')
export const newTask = z.object({ text: what, due: day.nullable().default(null), to: id.optional() })
export const taskChanges = z.object({ text: what, due: day.nullable(), done: z.boolean() }).partial()
export interface Task {
  id: string; userId: string; text: string; due: string | null
  created: number; done: number | null
  /** Who wrote it down, if it wasn't its owner. */
  by: string | null; byName: string | null
}
