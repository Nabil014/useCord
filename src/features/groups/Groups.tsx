// Private groups: their picture, and the dialogs to make one, add people and change it.
import { useState } from 'react'
import type { Channel, Member } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import { fold } from '../../lib/text.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { Dialog } from '../../ui/Dialog.tsx'
import { Icon } from '../../ui/Icon.tsx'

/** Where a conversation with one person shows their photo. */
export const GroupFace = () => <span className="avatar group-face" aria-hidden="true"><Icon name="users" /></span>

/** Several people of the team, with a filter. The ones ticked stay ticked while filtering. */
function PeoplePicker({ people, chosen, onChange }: { people: Member[]; chosen: string[]; onChange: (ids: string[]) => void }) {
  const [q, setQ] = useState('')
  const found = people.filter((m) => fold(m.name).includes(fold(q.trim())))
  if (!people.length) return <p className="hint">Ya está todo el equipo en el grupo.</p>
  return (
    <fieldset className="picker-field">
      <legend>Personas · elegidas: {chosen.length}</legend>
      <input type="search" value={q} placeholder="Buscar persona" aria-label="Buscar persona" maxLength={32} autoFocus
        onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }} />
      <ul className="picker">{found.map((m) => (
        <li key={m.id}><label className="check">
          <input type="checkbox" checked={chosen.includes(m.id)} onChange={(e) => onChange(e.target.checked ? [...chosen, m.id] : chosen.filter((id) => id !== m.id))} />
          <Avatar id={m.id} name={m.name} /><span>{m.name}</span>
        </label></li>
      ))}</ul>
      {!found.length && <p className="hint">No hay resultados.</p>}
    </fieldset>
  )
}

const Limit = ({ max }: { max: number }) => (
  <label>Máximo de personas (opcional)<input name="max" type="number" inputMode="numeric" min={3} max={10000} defaultValue={max || ''} placeholder="Sin límite" /></label>
)
const Name = ({ title }: { title: string }) => (
  <label>Nombre (opcional)<input name="name" defaultValue={title} maxLength={40} placeholder="Los nombres de quienes están" autoComplete="off" /></label>
)

export function NewGroupDialog({ people, onMade, onClose }: { people: Member[]; onMade: (c: Channel) => void; onClose: () => void }) {
  const [chosen, setChosen] = useState<string[]>([])
  return (
    <Dialog title="Nuevo grupo" saveLabel="Crear grupo" onClose={onClose}
      onSave={async (data) => onMade(await api<Channel>('/groups', { method: 'POST', body: { name: data.get('name'), people: chosen, max: Number(data.get('max')) } }))}>
      <PeoplePicker people={people} chosen={chosen} onChange={setChosen} />
      <Name title="" />
      <Limit max={0} />
      <p className="hint">Solo lo ven sus miembros, ni siquiera los administradores.</p>
    </Dialog>
  )
}

export function AddPeopleDialog({ channel, people, onClose }: { channel: Channel; people: Member[]; onClose: () => void }) {
  const [chosen, setChosen] = useState<string[]>([])
  return (
    <Dialog title="Añadir personas" saveLabel="Añadir" onClose={onClose} // With nobody left there is nothing to save, only to close.
      onSave={people.length ? () => api(`/groups/${channel.id}/people`, { method: 'POST', body: { people: chosen } }) : undefined}>
      {!!people.length && <p className="hint">Quien entre podrá leer todo lo que ya se habló.</p>}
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
      {owner ? <Limit max={max} /> : <p className="hint">{max ? `Admite hasta ${max} personas.` : 'Sin límite de personas.'} Lo cambia quien creó el grupo.</p>}
    </Dialog>
  )
}
