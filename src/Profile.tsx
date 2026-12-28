// The profile cards: yours, to change what you change often, and everyone else's, to read.
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { AVAILABILITY } from '../shared/schema.ts'
import type { Member, Position, Role } from '../shared/schema.ts'
import { Photo, Section } from './Account.tsx'
import { api, messageOf } from './api.ts'
import { Icon } from './Icon.tsx'
import { Identity, themeOf } from './Person.tsx'
import { RoomClock } from './Sidebar.tsx'

function Card({ className, style, label, onClose, children }: { className: string; style: CSSProperties; label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current!.showModal() }, [])
  return (
    <dialog ref={ref} className={className} style={style} onClose={onClose} aria-label={label} onClick={(e) => {
      const box = ref.current!.getBoundingClientRect() // A click on the backdrop closes it.
      if (e.target === ref.current && (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)) onClose()
    }}>{children}</dialog>
  )
}

/** What each person says, and the teams they are in with the role they have there. */
export function About({ member: m, teams }: { member: Member; teams: string[] }) {
  return (
    <div className="about">
      {m.status && <p className="says">{m.status}</p>}
      {(!!m.admin || !!teams.length) && <ul className="tags" aria-label="Equipos">
        {!!m.admin && <li>Admin</li>}
        {teams.map((t) => <li key={t}>{t}</li>)}
      </ul>}
    </div>
  )
}
export const teamsOf = (m: Member, roles: Role[], positions: Position[]) => roles.filter((r) => m.roles.includes(r.id))
  .map((r) => [r.name, positions.find((p) => p.id === m.positions[r.id])?.name].filter(Boolean).join(' · '))

export function ProfileDialog({ me, onStyle, onSettings, onClose }: { me: Member; onStyle: () => void; onSettings: () => void; onClose: () => void }) {
  const [error, setError] = useState('')
  const save = (body: object) => api('/me', { method: 'PATCH', body: { name: me.name, status: me.status, ...body } })
  const theme = themeOf(me)
  return (
    <Card className={'mini' + theme.className} style={theme.style} label="Mi perfil" onClose={onClose}>
      <Photo me={me} onStyle={onStyle} />
      <label>Estado<select aria-label="Estado" value={me.availability} onChange={(e) => {
        setError('')
        save({ availability: e.target.value }).catch((err) => setError(messageOf(err)))
      }}>
        {Object.entries(AVAILABILITY).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>
      {error && <p className="error" role="alert">{error}</p>}
      <Section title="Sobre ti" submit="Guardar" done="Guardado." onSubmit={(data) => save({ name: data.get('name'), status: data.get('status') })}>
        <label>Nombre<input name="name" defaultValue={me.name} required maxLength={32} autoComplete="username" /></label>
        <label>Mensaje de estado<input name="status" defaultValue={me.status} maxLength={80} placeholder="En qué estás" /></label>
      </Section>
      <div className="actions">
        <button type="button" onClick={onSettings}><Icon name="settings" size={16} /> Todos los ajustes</button>
        <button type="button" onClick={onClose}>Cerrar</button>
      </div>
    </Card>
  )
}

/** Someone else's profile: a card, or all of it. `room` is where they are talking, if you can see it. */
export function MemberCard({ member: m, online, room, teams, onMessage, onCall, onClose }: {
  member: Member; online: boolean; teams: string[]
  /** Without `onJoin` you cannot enter: it is a private call, or you are already there. */
  room: { name: string; since: number | undefined; onJoin?: () => void } | undefined
  onMessage: () => void; onCall: () => void; onClose: () => void
}) {
  const [full, setFull] = useState(false)
  const shut = useRef<HTMLButtonElement>(null)
  const theme = themeOf(m)
  const note = online ? AVAILABILITY[m.availability] : 'Sin conexión'
  return (
    <Card className={'person-card' + (full ? ' full' : '') + theme.className} style={theme.style} label={`Perfil de ${m.name}`} onClose={onClose}>
      <button type="button" ref={shut} className="shut" aria-label="Cerrar" title="Cerrar" onClick={onClose}><Icon name="close" /></button>
      <Identity member={m} online={online} note={note + (room && !full ? ` · ${room.name}` : '')} />
      <About member={m} teams={teams} />
      <div className="reach">
        {full && room && <section className="talking" aria-label="Llamada">
          <span className="speaker"><Icon name="voice" size={22} /></span>
          <p><strong>{room.name}</strong>{room.since !== undefined && <span>Con gente desde hace <RoomClock since={room.since} /></span>}</p>
          {room.onJoin && <button type="button" onClick={room.onJoin}>Unirse</button>}
        </section>}
        <div className="actions">
          <button type="button" className="primary" onClick={onMessage}>Enviar mensaje</button>
          {full ? <button type="button" onClick={onCall}><Icon name="phone" size={18} />Llamar</button>
            : <button type="button" onClick={() => { shut.current!.focus(); setFull(true) }}>Ver perfil completo</button>}
        </div>
      </div>
    </Card>
  )
}
