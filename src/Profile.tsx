// The profile cards: yours, to change what you change often, and everyone else's, to read.
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AVAILABILITY } from '../shared/schema.ts'
import type { Member, Position, Role } from '../shared/schema.ts'
import { Photo, Section } from './Account.tsx'
import { api, messageOf } from './api.ts'
import { Icon } from './Icon.tsx'
import { Avatar, personStyle } from './Person.tsx'

function Card({ className, label, onClose, children }: { className: string; label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current!.showModal() }, [])
  return (
    <dialog ref={ref} className={className} onClose={onClose} aria-label={label} onClick={(e) => {
      const box = ref.current!.getBoundingClientRect() // A click on the backdrop closes it.
      if (e.target === ref.current && (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)) onClose()
    }}>{children}</dialog>
  )
}

export function ProfileDialog({ me, onSettings, onClose }: { me: Member; onSettings: () => void; onClose: () => void }) {
  const [error, setError] = useState('')
  const save = (body: object) => api('/me', { method: 'PATCH', body: { name: me.name, status: me.status, ...body } })
  return (
    <Card className="mini" label="Mi perfil" onClose={onClose}>
      <Photo me={me} />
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

/** Someone else's profile. `room` is where they are talking, if you can see it. */
export function MemberCard({ member: m, online, room, roles, positions, onMessage, onClose }: {
  member: Member; online: boolean; room: string | undefined; roles: Role[]; positions: Position[]; onMessage: () => void; onClose: () => void
}) {
  const teams = roles.filter((r) => m.roles.includes(r.id))
    .map((r) => [r.name, positions.find((p) => p.id === m.positions[r.id])?.name].filter(Boolean).join(' · '))
  return (
    <Card className="person-card" label={`Perfil de ${m.name}`} onClose={onClose}>
      <div className="photo" style={personStyle(m.id)}>
        <Avatar id={m.id} name={m.name} online={online} />
        <strong>{m.name}</strong>
      </div>
      <p className="availability">{online ? AVAILABILITY[m.availability] : 'Sin conexión'}{room && ` · ${room}`}</p>
      {m.status && <p className="says">{m.status}</p>}
      {(!!m.admin || !!teams.length) && <ul className="tags" aria-label="Equipos">
        {!!m.admin && <li>Admin</li>}
        {teams.map((t) => <li key={t}>{t}</li>)}
      </ul>}
      <div className="actions">
        <button type="button" onClick={onClose}>Cerrar</button>
        <button type="button" className="primary" onClick={onMessage}>Enviar mensaje</button>
      </div>
    </Card>
  )
}
