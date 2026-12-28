// The profile cards: yours, to change what you change often, and everyone else's, to read.
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { AVAILABILITY } from '../shared/schema.ts'
import type { Availability, Member, Position, Role } from '../shared/schema.ts'
import { usePhoto } from './Account.tsx'
import { api, messageOf } from './api.ts'
import { Icon } from './Icon.tsx'
import { Banner, Framed, Identity, Lettered, themeOf } from './Person.tsx'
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

/** Yours, for what changes during the day: each thing is one click away. The rest is in the editor and in the settings. */
export function ProfileDialog({ me, teams, onStyle, onSettings, onClose }: { me: Member; teams: string[]; onStyle: () => void; onSettings: () => void; onClose: () => void }) {
  const [text, setText] = useState(me.status)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const { parts, reading, pick } = usePhoto(me)
  const theme = themeOf(me)
  const save = async (body: Partial<Pick<Member, 'status' | 'availability'>>) => {
    setError('')
    try { await api('/me', { method: 'PATCH', body: { name: me.name, status: me.status, ...body } }); return true } catch (e) { setError(messageOf(e)); return false }
  }
  return (
    <Card className={'mini' + theme.className} style={theme.style} label="Mi perfil" onClose={onClose}>
      <button type="button" className="shut" aria-label="Cerrar" title="Cerrar" onClick={onClose}><Icon name="close" /></button>
      <Banner member={me} />
      <div className="identity">
        <button type="button" className="change" aria-label="Cambiar foto" title="Cambiar foto" disabled={reading} onClick={pick}>
          <Framed member={me} online /><span className="pencil"><Icon name="edit" size={16} /></span>
        </button>
        <form className="bubble" onSubmit={async (e) => { e.preventDefault(); if (await save({ status: text.trim() })) setSaved(true) }}>
          <textarea aria-label="Mensaje de estado" rows={1} maxLength={80} placeholder="¿En qué estás?" value={text}
            onChange={(e) => { setText(e.target.value.replace(/\n/g, ' ')); setSaved(false) }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form!.requestSubmit() } }} />
          {saved ? <span className="ok" role="status"><Icon name="check" size={18} /><span className="sr">Guardado</span></span>
            : text.trim() !== me.status && <button className="primary" aria-label="Guardar" title="Guardar"><Icon name="check" size={18} /></button>}
        </form>
        <Lettered member={me} />
      </div>
      <About member={{ ...me, status: '' }} teams={teams} />
      {parts}
      <div className="states" role="group" aria-label="Estado">
        {(Object.keys(AVAILABILITY) as Availability[]).map((id) => (
          <button key={id} type="button" aria-pressed={me.availability === id} onClick={() => save({ availability: id })}>
            <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12"><circle className={'dot ' + id} cx="6" cy="6" r="6" /></svg>{AVAILABILITY[id]}
          </button>
        ))}
        {me.availability === 'dnd' && <p>No suenan ni avisan las menciones, los mensajes privados ni las llamadas.</p>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="exits">
        <button type="button" onClick={onStyle}><Icon name="edit" size={18} />Personalizar perfil<Icon name="right" size={16} /></button>
        <button type="button" onClick={onSettings}><Icon name="settings" size={18} />Todos los ajustes<Icon name="right" size={16} /></button>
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
