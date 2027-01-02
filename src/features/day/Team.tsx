// «Mi equipo»: who waits for whom, what is due and the report of each one.
import { useState } from 'react'
import { REQUEST_KINDS, type Report } from '../../../shared/schema.ts'
import { ago, dayOf } from '../../lib/dates.ts'
import type { Subscribe } from '../../lib/events.ts'
import { useSelf } from '../../store/selectors.ts'
import { usePick } from '../../store/store.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { Button, IconButton } from '../../ui/Button.tsx'
import { cn } from '../../ui/cn.ts'
import { Select } from '../../ui/Field.tsx'
import { Icon } from '../../ui/Icon.tsx'
import { ErrorText, Hint } from '../../ui/Text.tsx'
import { KIND_ICONS } from './AskDialog.tsx'
import { Part } from './Part.tsx'
import { useTeamDay } from './useTeamDay.ts'
import { dueText } from './words.ts'

const long = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' })
const noon = (day: string) => new Date(day + 'T12:00')

function ReportCard({ report, name }: { report: Report; name: string }) {
  const note = (label: string, text: string, bad = false) => text && <><dt className={cn('mt-2 text-sm font-semibold', bad ? 'text-bad' : 'text-dim')}>{label}</dt><dd className="whitespace-pre-wrap wrap-anywhere">{text}</dd></>
  return (
    <article aria-label={`Reporte de ${name}`} className="flex gap-3 border-b border-line py-4 last:border-0">
      <Avatar id={report.userId} name={name} className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <strong className="font-semibold wrap-anywhere">{name}</strong>
        {!!report.did.length && <ul className="mt-1 list-disc pl-4.5 marker:text-dim">{report.did.map((d, i) => <li key={i} className="wrap-anywhere">{d}</li>)}</ul>}
        <dl>{note('Sigue', report.next)}{note('Le bloquea', report.blocked, true)}</dl>
      </div>
    </article>
  )
}

export function Team({ subscribe, onPerson }: { subscribe: Subscribe; onPerson: (id: string) => void }) {
  const { members, roles } = usePick('members', 'roles')
  const self = useSelf(), today = dayOf(Date.now())
  const [role, setRole] = useState(self.roles[0] ?? '')
  const [day, setDay] = useState(today)
  const { team, error } = useTeamDay(day, subscribe)
  const people = members.filter((m) => !role || m.roles.includes(role)), inTeam = new Set(people.map((m) => m.id))
  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? 'Alguien'
  const move = (days: number) => { const d = noon(day); d.setDate(d.getDate() + days); setDay(dayOf(+d)) }
  const waiting = team?.waiting.filter((w) => inTeam.has(w.from) || inTeam.has(w.to)) ?? [], due = team?.due.filter((t) => inTeam.has(t.userId)) ?? []
  const reports = team?.reports.filter((r) => inTeam.has(r.userId)) ?? []
  const missing = people.filter((m) => !reports.some((r) => r.userId === m.id)).map((m) => m.name)
  const date = day === today ? 'Hoy' : long.format(noon(day))
  return <>
    {!!roles.length && <div className="w-70 max-w-full"><Select label="Equipo" value={role} onChange={(e) => setRole(e.target.value)}>
      <option value="">Todos</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
    </Select></div>}
    <ErrorText>{error}</ErrorText>
    <div className="grid items-start gap-8 wide:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] wide:gap-12">
      <Part title="Reportes del día" action={<>
        <IconButton icon="left" label="Día anterior" onClick={() => move(-1)} />
        <span className="text-sm font-semibold first-letter:uppercase" aria-live="polite">{date}</span>
        <IconButton icon="right" label="Día siguiente" disabled={day >= today} className="disabled:opacity-40" onClick={() => move(1)} />
      </>}>
        {reports.map((r) => <ReportCard key={r.userId} report={r} name={nameOf(r.userId)} />)}
        {team && !reports.length && <Hint className="py-4">{day === today ? 'Aún nadie ha enviado su reporte.' : 'Nadie envió su reporte ese día.'}</Hint>}
        {team && !!reports.length && !!missing.length && <Hint className="py-4">Sin reporte: {missing.join(', ')}.</Hint>}
      </Part>
      <div className="grid gap-8">
        <Part title="Esperan respuesta">
          {waiting.length ? <ul>{waiting.map((w) => (
            <li key={w.id} className="flex items-center gap-3 border-b border-line py-3 last:border-0">
              <Avatar id={w.from} name={nameOf(w.from)} />
              <div className="min-w-0 flex-1"><p className="wrap-anywhere"><strong className="font-semibold">{nameOf(w.from)}</strong> espera a <strong className="font-semibold">{w.to === self.id ? 'ti' : nameOf(w.to)}</strong></p>
                <p className={cn('flex items-center gap-1 text-sm', w.kind === 'blocker' ? 'font-semibold text-bad' : 'text-dim')}><Icon name={KIND_ICONS[w.kind]} size={14} />{REQUEST_KINDS[w.kind]} · {ago(w.created)}</p></div>
              {w.from !== self.id && <Button size="sm" aria-label={`Ver a ${nameOf(w.from)}`} onClick={() => onPerson(w.from)}>Ver</Button>}
            </li>
          ))}</ul> : team && <Hint className="py-4">Nadie está esperando.</Hint>}
        </Part>
        <Part title={day === today ? 'Vence hoy' : 'Vencía ese día'}>
          {due.length ? <ul>{due.map((t) => { const when = dueText(t.due!); return (
            <li key={t.id} className="border-b border-line py-3 last:border-0"><p className="wrap-anywhere">{t.text}</p>
              <p className={cn('text-sm', when.late ? 'font-semibold text-bad' : 'text-dim')}>{nameOf(t.userId)} · {when.text}</p></li>
          ) })}</ul> : team && <Hint className="py-4">Nada pendiente para esa fecha.</Hint>}
        </Part>
      </div>
    </div>
  </>
}
