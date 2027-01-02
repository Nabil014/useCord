// The meetings in your day: the ones going on, today's, and the ones you weren't in.
import { useEffect, useState } from 'react'
import type { MeetingBrief } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import { ago, dayOf, hour } from '../../lib/dates.ts'
import type { Subscribe } from '../../lib/events.ts'
import { edit, look } from '../../store/actions.ts'
import { usePick } from '../../store/store.ts'
import { Button } from '../../ui/Button.tsx'
import { RoomClock } from '../../ui/RoomClock.tsx'
import { lasted } from './words.ts'

export function useMeetings(subscribe: Subscribe) {
  const [list, setList] = useState<MeetingBrief[]>([])
  useEffect(() => {
    let gone = false
    const load = () => api<MeetingBrief[]>('/meetings').then((m) => { if (!gone) setList(m) }, () => {}) // Tried again with the next change.
    void load()
    const stop = subscribe((e) => { if (e.t === 'meeting-saved' || e.t === 'reconnected') void load() })
    return () => { gone = true; stop() }
  }, [])
  return list
}

const line = 'flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-3 last:border-0'
const words = 'min-w-0 flex-[1_1_180px] wrap-anywhere'
const count = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : '')
const left = (m: MeetingBrief) => [count(m.decisions, 'decisión', 'decisiones'), count(m.tasks, 'pendiente', 'pendientes')].filter(Boolean).join(', ')

/** The rooms with people now, and what you met about today. */
export function TodayMeetings({ meetings, now }: { meetings: MeetingBrief[]; now: number }) {
  const { channels, presence, since, members } = usePick('channels', 'presence', 'since', 'members')
  const busy = channels.filter((c) => c.type === 'voice' && !c.direct && Object.values(presence.voice).includes(c.id))
  const mine = meetings.filter((m) => m.attended && dayOf(m.ended) === dayOf(now))
  return <ul>
    {busy.map((c) => { const inside = members.filter((m) => presence.voice[m.id] === c.id).map((m) => m.name); return (
      <li key={c.id} className={line}><div className={words}><p className="font-semibold">{presence.topics[c.id] || c.name}</p>
        <p className="text-sm text-dim"><span className="font-semibold text-live">Ahora</span> · {inside.slice(0, 3).join(', ')}{inside.length > 3 && ` y ${inside.length - 3} más`}{since[c.id] !== undefined && <> · <RoomClock since={since[c.id]!} /></>}</p></div>
        <Button size="sm" aria-label={`Ver ${c.name}`} onClick={() => look(c)}>Ver sala</Button></li>
    ) })}
    {mine.map((m) => <li key={m.id} className={line}><div className={words}><p className="font-semibold">{m.title}</p><p className="text-sm text-dim">{hour.format(m.started)} · {lasted(m.ended - m.started)}{left(m) && ` · ${left(m)}`}</p></div>
      <Button size="sm" aria-label={`Ver lo que quedó de ${m.title}`} onClick={() => edit({ kind: 'meeting', id: m.id })}>Ver</Button></li>)}
    {!busy.length && !mine.length && <li className="py-4 text-sm text-dim">Aún no hay reuniones hoy.</li>}
  </ul>
}

/** Only what you haven't read. */
export const missedOf = (meetings: MeetingBrief[]) => meetings.filter((m) => !m.attended && !m.seen)
export function MissedMeetings({ meetings, now }: { meetings: MeetingBrief[]; now: number }) {
  return <ul>{meetings.slice(0, 8).map((m) => (
    <li key={m.id} className={line}><div className={words}><p className="font-semibold">{m.title}{!!m.mine && <span className="ml-2 inline-block rounded-md bg-mention px-2 py-0.5 text-sm">Te toca</span>}</p>
      <p className="text-sm text-dim">{m.place} · {ago(m.ended, now)}{left(m) && ` · ${left(m)}`}</p></div>
      <Button size="sm" aria-label={`Ver lo que quedó de ${m.title}`} onClick={() => edit({ kind: 'meeting', id: m.id })}>Ver</Button></li>
  ))}</ul>
}
