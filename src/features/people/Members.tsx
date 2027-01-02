// Everyone in the team, grouped by their first team, with who is offline at the end.
import { useContext } from 'react'
import { AVAILABILITY, type Channel, type Member, type Position, type Presence, type Role } from '../../../shared/schema.ts'
import { personStyle, ShowProfile } from '../../lib/people.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { IconButton } from '../../ui/Button.tsx'
import { cn } from '../../ui/cn.ts'

const tag = 'ml-1.5 inline-block max-w-full truncate rounded-sm bg-high px-1.5 align-bottom text-xs font-semibold not-italic'
const action = 'size-8 hover:bg-high pointer-coarse:w-10'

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
      <h3 className="px-2 pt-4 pb-1.5 text-sm font-semibold wrap-anywhere text-dim">{g.name} — {g.list.length}</h3>
      <ul>{g.list.map((m) => {
        const room = channels.find((c) => c.id === voice[m.id]), here = online.has(m.id)
        return (
          <li key={m.id} className="member group/member relative flex min-h-12 items-center gap-2 rounded-lg px-2 py-1 hover:bg-raised" style={personStyle(m.id)}>
            <button data-slot="button" type="button" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-sm text-left" aria-label={`Ver perfil de ${m.name}`} onClick={() => show(m.id)}>
              <Avatar id={m.id} name={m.name} online={here} className={here ? undefined : 'opacity-50'} />
              <span className="min-w-0 flex-1 leading-tight wrap-anywhere">
                <strong className={cn('font-semibold', here ? 'text-(--person-text)' : 'text-dim')}>{m.name}</strong>{!!m.admin && <em className={cn(tag, 'bg-accent text-on-accent')}>Admin</em>}
                {roles.filter((r) => m.roles.includes(r.id)).map((r) => {
                  // Under the team's own heading only the role in it is news.
                  const label = r.id === g.id ? position(m, r.id) : [r.name, position(m, r.id)].filter(Boolean).join(' · ')
                  return label && <em key={r.id} className={tag}>{label}</em>
                })}
                {here && m.availability !== 'available' && <small className="block">{AVAILABILITY[m.availability]}</small>}
                {room && <small className="block">{room.direct ? 'En llamada' : `En ${room.name}`}</small>}
                {m.status && <small className="block">{m.status}</small>}
              </span>
            </button>
            {/* What you can do with someone shows up when you point at them. A finger can't, so it stays. */}
            <span className="absolute right-1 flex rounded-md bg-raised opacity-0 group-hover/member:opacity-100 focus-within:opacity-100 pointer-coarse:static pointer-coarse:bg-transparent pointer-coarse:opacity-100">
              {m.id !== self && <IconButton icon="chat" size={16} label={`Mensaje a ${m.name}`} title="Mensaje privado" className={action} onClick={() => onMessage(m)} />}
              {(admin || leader) && <IconButton icon="edit" size={16} label={`Gestionar a ${m.name}`} title="Gestionar" className={action} onClick={() => onManage(m)} />}
              {admin && m.id !== self && <IconButton icon="close" size={16} label={`Expulsar a ${m.name}`} title="Expulsar" className={action} onClick={() => onRemove(m)} />}
            </span>
          </li>
        )
      })}</ul>
    </section>
  ))
}
