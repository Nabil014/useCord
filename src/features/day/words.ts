// How a request and a task are told.
import type { HelpRequest, Task } from '../../../shared/schema.ts'
import { dayOf } from '../../lib/dates.ts'

/** Where a request is, for whoever reads it. */
export function stateOf(r: HelpRequest, me: string) {
  const mine = r.from === me
  if (r.later) return { text: mine ? 'Lo mira en 15 min' : 'En 15 min', good: false }
  return {
    waiting: { text: mine ? 'En espera' : r.replies.length ? 'Te volvió a escribir' : 'Te espera', good: false },
    reviewing: { text: mine ? 'Lo está revisando' : 'Revisando', good: false },
    answered: { text: mine ? 'Te respondió' : 'Respondido', good: true },
    changes: { text: 'Pide cambios', good: false },
    approved: { text: 'Aprobado', good: true },
    done: { text: 'Resuelto', good: true },
  }[r.status]
}

/** What just happened with a request, when it is your turn. Nothing if there is nothing for you to do. */
export function newsOf(r: HelpRequest, me: string) {
  if (r.to === me) return r.status !== 'waiting' ? '' : r.replies.length ? `${r.fromName} te volvió a escribir`
    : r.later ? `${r.fromName} quiere hablar contigo en 15 min`
    : { review: `${r.fromName} te pide una revisión`, question: `${r.fromName} tiene una duda`, blocker: `${r.fromName} está bloqueado` }[r.kind]
  return { answered: `${r.toName} te respondió`, changes: `${r.toName} pide cambios`, approved: `${r.toName} lo aprobó`, waiting: '', reviewing: '', done: '' }[r.status]
}

/** «PR #12» for a pull request; the site for anything else. */
export function linkName(link: string) {
  const pull = /\/(?:pull|merge_requests)\/(\d+)/.exec(link)
  return pull ? `PR #${pull[1]}` : new URL(link).hostname.replace(/^www\./, '')
}

const short = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' })
/** When a task is due, and whether it is late. */
export function dueText(due: NonNullable<Task['due']>, now = Date.now()) {
  const today = dayOf(now), tomorrow = new Date(now)
  tomorrow.setDate(tomorrow.getDate() + 1)
  const date = short.format(new Date(due + 'T12:00'))
  return due === today ? { text: 'Hoy', late: false } : due === dayOf(+tomorrow) ? { text: 'Mañana', late: false }
    : due < today ? { text: `Venció el ${date}`, late: true } : { text: date, late: false }
}
