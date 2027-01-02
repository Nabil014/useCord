// Everyone in the team, grouped by their first team, with who is offline at the end.
import { useContext } from 'react'
import { AVAILABILITY, type Channel, type Member, type Position, type Presence, type Role } from '../../../shared/schema.ts'
import { personStyle, ShowProfile } from '../../lib/people.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { Icon } from '../../ui/Icon.tsx'

interface Props {
  members: Member[]; roles: Role[]; channels: Channel[]; online: Set<string>; voice: Presence['voice']; self: string; admin: boolean
  positions: Position[]; leader: boolean
  onMessage: (m: Member) => void; onManage: (m: Member) => void; onRemove: (m: Member) => void
}

export function Members({ members, roles, channels, online, voice, self, admin, positions, leader, onMessage, onManage, onRemove }: Props) {
  const show = useContext(ShowProfile)
  const position = (m: Member, team: string) => positions.find((p) => p.id === m.positions[team])?.name
  const present = members.filter((m) => online.has(m.id))
  const teamOf = (m: Member) => roles.find((r) => m.roles.includes(r.id))?.id
  const groups = [
    ...roles.map((r) => ({ id: r.id, name: r.name, list: present.filter((m) => teamOf(m) === r.id) })),
    { id: 'online', name: 'En línea', list: present.filter((m) => !teamOf(m)) },
    { id: 'offline', name: 'Sin conexión', list: members.filter((m) => !online.has(m.id)) },
  ].filter((g) => g.list.length)

  return groups.map((g) => (
    <section key={g.id} className="group">
      <h3>{g.name} — {g.list.length}</h3>
      <ul>{g.list.map((m) => {
        const room = channels.find((c) => c.id === voice[m.id])
        return (
          <li key={m.id} className={'member' + (online.has(m.id) ? ' online' : '')} style={personStyle(m.id)}>
            <button type="button" className="who" aria-label={`Ver perfil de ${m.name}`} onClick={() => show(m.id)}>
            <Avatar id={m.id} name={m.name} online={online.has(m.id)} />
            <span><strong>{m.name}</strong>{!!m.admin && <em className="admin">Admin</em>}
              {roles.filter((r) => m.roles.includes(r.id)).map((r) => {
                // Under the team's own heading only the role in it is news.
                const label = r.id === g.id ? position(m, r.id) : [r.name, position(m, r.id)].filter(Boolean).join(' · ')
                return label && <em key={r.id}>{label}</em>
              })}
              {online.has(m.id) && m.availability !== 'available' && <small>{AVAILABILITY[m.availability]}</small>}
              {room && <small>{room.direct ? 'En llamada' : `En ${room.name}`}</small>}
              {m.status && <small className="says">{m.status}</small>}</span>
            </button>
            <span className="member-actions">
              {m.id !== self && <button className="icon remove" aria-label={`Mensaje a ${m.name}`} title="Mensaje privado" onClick={() => onMessage(m)}><Icon name="chat" size={16} /></button>}
              {(admin || leader) && <button className="icon remove" aria-label={`Gestionar a ${m.name}`} title="Gestionar" onClick={() => onManage(m)}><Icon name="edit" size={16} /></button>}
              {admin && m.id !== self && <button className="icon remove" aria-label={`Expulsar a ${m.name}`} title="Expulsar" onClick={() => onRemove(m)}><Icon name="close" size={16} /></button>}
            </span>
          </li>
        )
      })}</ul>
    </section>
  ))
}
