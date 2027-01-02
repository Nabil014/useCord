// The report writes itself from what you did, and is asked for at the end of the day.
import type { HelpRequest, Task } from '../../../shared/schema.ts'
import { dayOf } from '../../lib/dates.ts'

/** What you did today, one line each. */
export function didToday(tasks: Task[], requests: HelpRequest[], me: string, now = Date.now()) {
  const today = dayOf(now), line = (text: string) => text.replace(/\s+/g, ' ').trim()
  const done = tasks.filter((t) => t.done && dayOf(t.done) === today).map((t) => t.text)
  const mine = requests.filter((r) => dayOf(r.updated) === today)
  const attended = mine.filter((r) => r.to === me && r.status !== 'waiting' && r.status !== 'reviewing')
    .map((r) => `${{ review: 'Revisar', question: 'Resolver la duda', blocker: 'Desbloquear' }[r.kind]} (${r.fromName}): ${r.text}`)
  const asked = mine.filter((r) => r.from === me && dayOf(r.created) === today && r.kind === 'review').map((r) => `Enviar a revisión: ${r.text}`)
  return [...new Set([...done, ...attended, ...asked].map((text) => line(text).slice(0, 300)))].slice(0, 50)
}

/** Working days from half past five on. */
export const isReportTime = (at: Date) => at.getDay() % 6 !== 0 && at.getHours() * 60 + at.getMinutes() >= 17 * 60 + 30
