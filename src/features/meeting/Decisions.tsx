// «Decisiones»: everything that was decided, why and what was left out.
import { useEffect, useState } from 'react'
import type { LoggedDecision } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { ago } from '../../lib/dates.ts'
import type { Subscribe } from '../../lib/events.ts'
import { edit } from '../../store/actions.ts'
import { set, usePick } from '../../store/store.ts'
import { Button, IconButton } from '../../ui/Button.tsx'
import { Select } from '../../ui/Field.tsx'
import { ErrorText, Hint } from '../../ui/Text.tsx'

export function Decisions({ subscribe }: { subscribe: Subscribe }) {
  const { members, roles, connected } = usePick('members', 'roles', 'connected')
  const [list, setList] = useState<LoggedDecision[] | null>(null)
  const [error, setError] = useState('')
  const [role, setRole] = useState('')
  useEffect(() => {
    let gone = false
    const load = () => api<LoggedDecision[]>('/decisions').then((d) => { if (!gone) { setList(d); setError('') } }, (e) => { if (!gone) setError(messageOf(e)) })
    void load()
    const stop = subscribe((e) => { if (e.t === 'meeting-saved' || e.t === 'reconnected') void load() })
    return () => { gone = true; stop() }
  }, [])
  const team = new Set(members.filter((m) => m.roles.includes(role)).map((m) => m.id))
  const shown = list?.filter((d) => !role || d.people.some((p) => team.has(p)))
  return <>
    <header className="flex h-15 shrink-0 items-center gap-1.5 border-b border-line pr-3 pl-5 max-md:pl-2">
      <IconButton icon="menu" label="Canales" className="md:hidden" onClick={() => set({ menu: true })} />
      <h2 className="min-w-0 flex-1 truncate text-lg font-bold">Decisiones</h2>
      {!connected && <span className="text-sm font-semibold text-live" role="status">Reconectando…</span>}
    </header>
    <div className="min-h-0 flex-1 overflow-y-auto"><div className="mx-auto grid max-w-190 gap-6 px-5 py-7 max-md:px-4 max-md:py-5">
      {!!roles.length && <div className="w-70 max-w-full"><Select label="Equipo" value={role} onChange={(e) => setRole(e.target.value)}><option value="">Todos</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select></div>}
      <ErrorText>{error}</ErrorText>
      {shown && !shown.length && <Hint>{role ? 'Nadie de este equipo ha tomado parte en una decisión.' : 'Aquí queda lo que se decide en las reuniones: lo que anoten, lo que gane una votación y lo que recoja el resumen.'}</Hint>}
      {!!shown?.length && <ul>{shown.map((d) => (
        <li key={d.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 border-b border-line py-4 first:pt-0 last:border-0">
          <div className="min-w-0 flex-[1_1_260px] wrap-anywhere">
            <p className="text-base font-semibold">{d.text}</p>
            {d.why && <p className="mt-0.5">{d.why}</p>}
            {d.discarded && <p className="mt-0.5 text-dim">Se descartó: {d.discarded}</p>}
            <p className="mt-1 text-sm text-dim">{d.place} · {ago(d.created)}</p>
          </div>
          <Button size="sm" aria-label={`Ver la reunión: ${d.text}`} onClick={() => edit({ kind: 'meeting', id: d.meetingId })}>Ver reunión</Button>
        </li>
      ))}</ul>}
    </div></div>
  </>
}
