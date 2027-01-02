// Private groups: their picture, and the dialogs to make one, add people and change it.
import { useState } from 'react'
import type { Channel, Member } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import { fold } from '../../lib/text.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { Dialog } from '../../ui/Dialog.tsx'
import { Check, Field, Fieldset, SearchField } from '../../ui/Field.tsx'
import { Icon } from '../../ui/Icon.tsx'
import { Hint } from '../../ui/Text.tsx'

/** Where a conversation with one person shows their photo. */
export const GroupFace = () => <span className="avatar bg-accent text-on-accent" aria-hidden="true"><Icon name="users" className="size-[58%]" /></span>

/** Several people of the team, with a filter. The ones ticked stay ticked while filtering. */
function PeoplePicker({ people, chosen, onChange }: { people: Member[]; chosen: string[]; onChange: (ids: string[]) => void }) {
  const [q, setQ] = useState('')
  const found = people.filter((m) => fold(m.name).includes(fold(q.trim())))
  if (!people.length) return <Hint>Ya está todo el equipo en el grupo.</Hint>
  return (
    <Fieldset legend={`Personas · elegidas: ${chosen.length}`}>
      <SearchField label="Buscar persona" value={q} maxLength={32} autoFocus
        onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }} />
      {/* A short list that scrolls, so that the buttons under it stay in sight. */}
      <ul className="max-h-[min(264px,32dvh)] overflow-y-auto">{found.map((m) => (
        <li key={m.id}><Check className="min-h-11 rounded-md px-2 hover:bg-hover" checked={chosen.includes(m.id)} onChange={(e) => onChange(e.target.checked ? [...chosen, m.id] : chosen.filter((id) => id !== m.id))}>
          <span className="flex items-center gap-2.5"><Avatar id={m.id} name={m.name} className="size-7.5 text-sm" /><span className="min-w-0">{m.name}</span></span>
        </Check></li>
      ))}</ul>
      {!found.length && <Hint>No hay resultados.</Hint>}
    </Fieldset>
  )
}

const Limit = ({ max }: { max: number }) =>
  <Field label="Máximo de personas (opcional)" name="max" type="number" inputMode="numeric" min={3} max={10000} defaultValue={max || ''} placeholder="Sin límite" />
const Name = ({ title }: { title: string }) =>
  <Field label="Nombre (opcional)" name="name" defaultValue={title} maxLength={40} placeholder="Los nombres de quienes están" autoComplete="off" />

export function NewGroupDialog({ people, onMade, onClose }: { people: Member[]; onMade: (c: Channel) => void; onClose: () => void }) {
  const [chosen, setChosen] = useState<string[]>([])
  return (
    <Dialog title="Nuevo grupo" saveLabel="Crear grupo" onClose={onClose}
      onSave={async (data) => onMade(await api<Channel>('/groups', { method: 'POST', body: { name: data.get('name'), people: chosen, max: Number(data.get('max')) } }))}>
      <PeoplePicker people={people} chosen={chosen} onChange={setChosen} />
      <Name title="" />
      <Limit max={0} />
      <Hint>Solo lo ven sus miembros, ni siquiera los administradores.</Hint>
    </Dialog>
  )
}

export function AddPeopleDialog({ channel, people, onClose }: { channel: Channel; people: Member[]; onClose: () => void }) {
  const [chosen, setChosen] = useState<string[]>([])
  return (
    <Dialog title="Añadir personas" saveLabel="Añadir" onClose={onClose} // With nobody left there is nothing to save, only to close.
      onSave={people.length ? () => api(`/groups/${channel.id}/people`, { method: 'POST', body: { people: chosen } }) : undefined}>
      {!!people.length && <Hint>Quien entre podrá leer todo lo que ya se habló.</Hint>}
      <PeoplePicker people={people} chosen={chosen} onChange={setChosen} />
    </Dialog>
  )
}

export function GroupDialog({ channel, owner, onClose }: { channel: Channel; owner: boolean; onClose: () => void }) {
  const { title, max } = channel.group!
  return (
    <Dialog title="Editar grupo" onClose={onClose}
      onSave={(data) => api(`/groups/${channel.id}`, { method: 'PATCH', body: { name: data.get('name'), ...(owner && { max: Number(data.get('max')) }) } })}>
      <Name title={title} />
      {owner ? <Limit max={max} /> : <Hint>{max ? `Admite hasta ${max} personas.` : 'Sin límite de personas.'} Lo cambia quien creó el grupo.</Hint>}
    </Dialog>
  )
}
