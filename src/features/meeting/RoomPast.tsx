import type { MeetingBrief, MeetingTask } from '../../../shared/schema.ts'
import { ago } from '../../lib/dates.ts'
import { edit } from '../../store/actions.ts'

const title = 'mb-1 text-sm font-semibold text-dim'
/** What earlier meetings of a room left: what is still to do, and the meetings themselves. */
export function RoomPast({ pending, past, nameOf }: { pending: MeetingTask[]; past: MeetingBrief[]; nameOf: (id: string) => string }) {
  if (!pending.length && !past.length) return null
  return (
    <div className="grid w-full gap-5 border-t border-line pt-5 text-left">
      {!!pending.length && <section aria-label="Quedó pendiente"><h3 className={title}>Quedó pendiente</h3><ul className="grid list-disc gap-1 pl-5">{pending.slice(0, 6).map((t) => <li key={t.id} className="wrap-anywhere">{t.text}{t.userId && <span className="text-dim"> · {nameOf(t.userId)}</span>}</li>)}</ul></section>}
      {!!past.length && <section aria-label="Reuniones anteriores"><h3 className={title}>Reuniones anteriores</h3><ul className="-mx-2">{past.map((m) => <li key={m.id}><button data-slot="button" type="button" className="flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-2 text-left hover:bg-raised" onClick={() => edit({ kind: 'meeting', id: m.id })}><span className="min-w-0 font-medium wrap-anywhere">{m.title}</span><span className="shrink-0 text-sm text-dim">{ago(m.ended)}</span></button></li>)}</ul></section>}
    </div>
  )
}
