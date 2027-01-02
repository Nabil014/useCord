// The end of the day: what each one did, and how the team is going.
import { z } from 'zod'
import type { HelpRequest, Task } from './requests.ts'

/** How long «Concentrarme» lasts. */
export const FOCUS_MS = 3_600_000
export const focus = z.object({ on: z.boolean() })

/** A day as `2027-01-31`. */
export const reportDay = z.object({ day: z.iso.date('Fecha no válida.') })
const line = z.string().trim().min(1).max(300, 'Cada línea admite hasta 300 caracteres.')
const note = z.string().trim().max(1000, 'Admite hasta 1000 caracteres.').default('')
export const report = z.object({ did: z.array(line).max(50, 'Admite hasta 50 líneas.'), next: note, blocked: note })
  .refine((r) => r.did.length || r.next || r.blocked, 'Escribe algo antes de enviarlo.')
export interface Report { userId: string; day: string; did: string[]; next: string; blocked: string; updated: number }
/** What a whole team can see of a day. A request says who waits for whom, not what about: that is between the two of them. */
export interface TeamDay {
  waiting: Pick<HelpRequest, 'id' | 'kind' | 'from' | 'to' | 'created'>[]
  due: Pick<Task, 'id' | 'userId' | 'text' | 'due'>[]
  reports: Report[]
}
