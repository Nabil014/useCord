// The dialogs for channels, categories and teams. The server checks every one of these again.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { Category, Channel, Member, Role } from '../shared/schema.ts'
import { api, messageOf } from './api.ts'

export function Dialog({ title, onClose, onSave, danger, children }: {
  title: string; onClose: () => void; onSave?: ((data: FormData) => Promise<unknown>) | undefined
  danger?: { label: string; confirm: string; run: () => Promise<unknown> } | undefined; children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { ref.current!.showModal() }, [])
  const attempt = async (work: () => Promise<unknown>) => {
    setBusy(true); setError('')
    try { await work(); onClose() } catch (e) { setError(messageOf(e)); setBusy(false) }
  }
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title}>
      <form onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        if (onSave) attempt(() => onSave(data))
      }}>
        <h2>{title}</h2>
        {children}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          {danger && <button type="button" className="delete" disabled={busy} onClick={() => { if (confirm(danger.confirm)) attempt(danger.run) }}>{danger.label}</button>}
          <button type="button" onClick={onClose}>{onSave ? 'Cancelar' : 'Cerrar'}</button>
          {onSave && <button className="primary" disabled={busy}>Guardar</button>}
        </div>
      </form>
    </dialog>
  )
}

function Teams({ roles, selected }: { roles: Role[]; selected: string[] }) {
  if (!roles.length) return <p className="hint">Todavía no hay equipos. Créalos con «Equipos», en la lista de miembros.</p>
  return <>{roles.map((r) => (
    <label key={r.id} className="check"><input type="checkbox" name="roles" value={r.id} defaultChecked={selected.includes(r.id)} />{r.name}</label>
  ))}</>
}

export function ChannelDialog({ channel, categoryId, categories, roles, onMove, onClose }: {
  channel?: Channel | undefined; categoryId: string | null; categories: Category[]; roles: Role[]
  onMove: (channelId: string, categoryId: string | null) => Promise<unknown>; onClose: () => void
}) {
  const [type, setType] = useState(channel?.type ?? 'text')
  const [isPrivate, setPrivate] = useState(!!channel?.private)
  return (
    <Dialog title={channel ? `Editar ${channel.name}` : 'Crear canal'} onClose={onClose}
      danger={channel && { label: 'Borrar canal', confirm: `¿Borrar "${channel.name}" con todo su contenido? No se puede deshacer.`,
        run: () => api('/channels/' + channel.id, { method: 'DELETE' }) }}
      onSave={async (data) => {
        const name = data.get('name'), category = String(data.get('category')) || null
        const access = { private: isPrivate, roles: data.getAll('roles') }
        if (!channel) return api('/channels', { method: 'POST', body: { name, type, categoryId: category, ...access } })
        await api('/channels/' + channel.id, { method: 'PATCH', body: { name, ...access,
          ...(channel.type === 'voice' && { maxPeople: Number(data.get('maxPeople')), maxScreens: Number(data.get('maxScreens')) }) } })
        if (category !== channel.categoryId) await onMove(channel.id, category)
      }}>
      <label>Nombre del canal<input name="name" defaultValue={channel?.name} maxLength={40} required autoFocus /></label>
      {!channel && <label>Tipo<select value={type} onChange={(e) => setType(e.target.value === 'voice' ? 'voice' : 'text')}>
        <option value="text">Texto</option><option value="voice">Voz y video</option>
      </select></label>}
      <label>Categoría<select name="category" defaultValue={channel ? channel.categoryId ?? '' : categoryId ?? ''}>
        <option value="">Sin categoría</option>
        {categories.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select></label>
      {channel?.type === 'voice' && <div className="pair">
        <label>Máximo de personas<input name="maxPeople" type="number" min={2} max={100} defaultValue={channel.maxPeople} required /></label>
        <label>Pantallas a la vez<input name="maxScreens" type="number" min={0} max={10} defaultValue={channel.maxScreens} required /></label>
      </div>}
      <label className="check"><input type="checkbox" checked={isPrivate} onChange={(e) => setPrivate(e.target.checked)} />Canal privado</label>
      {isPrivate && <fieldset><legend>Equipos con acceso (los administradores siempre entran)</legend>
        <Teams roles={roles} selected={channel?.roles ?? []} /></fieldset>}
    </Dialog>
  )
}

export function CategoryDialog({ category, onClose }: { category?: Category | undefined; onClose: () => void }) {
  return (
    <Dialog title={category ? `Editar ${category.name}` : 'Crear categoría'} onClose={onClose}
      danger={category && { label: 'Borrar categoría', confirm: `¿Borrar la categoría "${category.name}"? Sus canales se conservan.`,
        run: () => api('/categories/' + category.id, { method: 'DELETE' }) }}
      onSave={(data) => api('/categories' + (category ? '/' + category.id : ''), { method: category ? 'PATCH' : 'POST', body: { name: data.get('name') } })}>
      <label>Nombre de la categoría<input name="name" defaultValue={category?.name} maxLength={40} required autoFocus /></label>
    </Dialog>
  )
}

export function TeamsDialog({ roles, onClose }: { roles: Role[]; onClose: () => void }) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const attempt = async (work: () => Promise<unknown>) => { setError(''); try { await work() } catch (e) { setError(messageOf(e)) } }
  const add = () => attempt(async () => { if (name.trim()) { await api('/roles', { method: 'POST', body: { name } }); setName('') } })
  return (
    <Dialog title="Equipos" onClose={onClose}>
      {roles.map((r) => (
        <div className="row" key={r.id}>
          <input defaultValue={r.name} maxLength={40} aria-label={`Nombre del equipo ${r.name}`}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }}
            onBlur={(e) => { const next = e.target.value.trim(); if (next && next !== r.name) attempt(() => api('/roles/' + r.id, { method: 'PATCH', body: { name: next } })) }} />
          <button type="button" onClick={() => {
            if (confirm(`¿Borrar el equipo "${r.name}"? Sus miembros perderán el acceso a sus canales privados.`)) attempt(() => api('/roles/' + r.id, { method: 'DELETE' }))
          }}>Borrar</button>
        </div>
      ))}
      <div className="row">
        <input value={name} maxLength={40} placeholder="Nuevo equipo" aria-label="Nuevo equipo" onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
        <button type="button" onClick={add}>Añadir</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </Dialog>
  )
}

export function MemberDialog({ member, self, roles, onClose }: { member: Member; self: boolean; roles: Role[]; onClose: () => void }) {
  const [link, setLink] = useState('')
  const [message, setMessage] = useState('')
  const attempt = async (work: () => Promise<unknown>) => { setMessage(''); try { await work() } catch (e) { setMessage(messageOf(e)) } }
  return (
    <Dialog title={`Gestionar a ${member.name}`} onClose={onClose}
      onSave={(data) => api(`/members/${member.id}/roles`, { method: 'PUT', body: { roles: data.getAll('roles') } })}>
      <Teams roles={roles} selected={member.roles} />
      {!self && <fieldset><legend>Cuenta de {member.name}</legend>
        <button type="button" onClick={() => attempt(async () => {
          const { code } = await api<{ code: string }>(`/members/${member.id}/reset`, { method: 'POST' })
          setLink(`${location.origin}/#reset=${code}`)
        })}>Crear enlace de recuperación</button>
        {link && <label>Envíaselo solo a esa persona. Sirve una vez, durante 24 horas.
          <input readOnly value={link} aria-label="Enlace de recuperación" onFocus={(e) => e.target.select()} /></label>}
        {!!member.twoStep && <button type="button" onClick={() => {
          if (confirm(`¿Quitar la verificación en dos pasos de ${member.name}? Hazlo solo si confirmaste que es esa persona.`)) {
            attempt(() => api(`/members/${member.id}/2fa`, { method: 'DELETE' }))
          }
        }}>Quitar verificación en dos pasos</button>}
        {message && <p className="error" role="alert">{message}</p>}
      </fieldset>}
    </Dialog>
  )
}
