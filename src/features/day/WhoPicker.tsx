// Choosing one person. With a big team: a search, its teams and, once chosen, only that person.
import { useState } from 'react'
import type { Member } from '../../../shared/schema.ts'
import { stateText } from '../../lib/people.ts'
import { fold } from '../../lib/text.ts'
import { usePick } from '../../store/store.ts'
import { whereOf } from '../../store/talk.ts'
import type { Where } from '../../store/where.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { Button } from '../../ui/Button.tsx'
import { Fieldset, SearchField } from '../../ui/Field.tsx'
import { Hint } from '../../ui/Text.tsx'

/** Whoever can answer now goes first. */
const ORDER: Where[] = ['here', 'free', 'room', 'door', 'talking', 'quiet', 'away']
const PLACE: Partial<Record<Where, string>> = { here: 'En tu sala', free: 'Disponible', room: 'En una sala', door: 'En una sala privada', talking: 'En llamada' }
const MANY = 8

export const choice = 'relative flex min-h-13 cursor-pointer items-center gap-3 rounded-lg px-2.5 py-1.5 hover:bg-hover has-checked:bg-mention has-checked:inset-ring-2 has-checked:inset-ring-link has-focus-visible:outline-2 has-focus-visible:outline-focus'
export const radio = 'absolute inset-0 size-full cursor-pointer opacity-0'
const chip = 'min-h-8 rounded-md px-2.5 text-sm font-semibold text-dim hover:bg-hover hover:text-ink aria-pressed:bg-raised aria-pressed:text-ink pointer-coarse:min-h-11'

export function WhoPicker({ people, value, onChange }: { people: Member[]; value: string; onChange: (id: string) => void }) {
  const s = usePick('members', 'presence', 'callId', 'channels', 'roles', 'requests')
  const many = people.length > MANY
  const [q, setQ] = useState(''), [team, setTeam] = useState(''), [picking, setPicking] = useState(!value)
  // Set when it opens: a list that moves under the pointer makes you choose the wrong person. Then, who you ask most.
  const [order] = useState(() => {
    const asked = (id: string) => s.requests.filter((r) => r.to === id).length
    return people.map((m) => ({ id: m.id, name: m.name, at: ORDER.indexOf(whereOf(s, m.id)), asked: asked(m.id) }))
      .sort((a, b) => a.at - b.at || b.asked - a.asked || a.name.localeCompare(b.name)).map((m) => m.id)
  })
  const teams = s.roles.filter((r) => people.some((m) => m.roles.includes(r.id)))
  const chosen = people.find((m) => m.id === value), folded = many && !picking && chosen
  const words = fold(q.trim())
  const matches = order.flatMap((id) => people.find((m) => m.id === id && (!team || m.roles.includes(team)) && fold(m.name).includes(words)) ?? [])
  const shown = folded ? [folded] : matches
  const pick = (id: string) => { onChange(id); setPicking(false); setQ('') }
  return (
    <Fieldset legend="¿A quién?">
      {many && !folded && <>
        <SearchField label={`Buscar entre ${people.length} personas`} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault() // It takes the first one instead of sending.
          if (words && matches[0]) pick(matches[0].id)
        }} />
        {!!teams.length && <div role="group" aria-label="Equipo" className="flex flex-wrap gap-1">{[{ id: '', name: 'Todos' }, ...teams].map((r) =>
          <button key={r.id} data-slot="button" type="button" className={chip} aria-pressed={team === r.id} onClick={() => setTeam(r.id)}>{r.name}</button>)}</div>}
      </>}
      <div className="flex items-center gap-2">
        <div className="grid max-h-58 min-w-0 flex-1 grid-cols-2 gap-1 overflow-y-auto p-0.5 max-[419px]:grid-cols-1">{shown.map((m) => {
          const at = whereOf(s, m.id), online = s.presence.online.includes(m.id)
          return (
            <label key={m.id} className={choice}>
              {/* With the arrows you go through them; a click is final. */}
              <input data-slot="input" type="radio" name="to" value={m.id} required checked={value === m.id} onChange={() => onChange(m.id)} onClick={(e) => { if (e.detail) pick(m.id) }} className={radio} />
              <Avatar id={m.id} name={m.name} online={online} />
              <span className="min-w-0 leading-tight"><strong className="block truncate font-semibold">{m.name}</strong><span className="block truncate text-sm text-dim">{PLACE[at] ?? (online ? stateText(m) : 'Sin conexión')}</span></span>
            </label>
          )
        })}</div>
        {folded && <Button size="sm" onClick={() => setPicking(true)}>Cambiar</Button>}
      </div>
      {!shown.length && <Hint role="status">Nadie coincide.</Hint>}
    </Fieldset>
  )
}
