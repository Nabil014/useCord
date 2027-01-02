import { useState } from 'react'
import type { Position, Role } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { Dialog } from '../../ui/Dialog.tsx'

export function TeamsDialog({ roles, positions, onClose }: { roles: Role[]; positions: Position[]; onClose: () => void }) {
  const [name, setName] = useState('')
  const [positionName, setPositionName] = useState('')
  const [error, setError] = useState('')
  const attempt = async (work: () => Promise<unknown>) => { setError(''); try { await work() } catch (e) { setError(messageOf(e)) } }
  const add = () => attempt(async () => { if (name.trim()) { await api('/roles', { method: 'POST', body: { name } }); setName('') } })
  const addPosition = () => attempt(async () => {
    if (positionName.trim()) { await api('/positions', { method: 'POST', body: { name: positionName } }); setPositionName('') }
  })
  return (
    <Dialog title="Equipos y roles" onClose={onClose}>
      <h3>Equipos</h3>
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
      <h3>Roles dentro de un equipo</h3>
      <p className="hint">Con «Gestiona el equipo», quien tenga el rol añade y quita miembros, crea y edita sus canales privados y modera sus salas.</p>
      {positions.map((p) => (
        <div className="row position" key={p.id}>
          <input key={p.name} defaultValue={p.name} maxLength={40} aria-label={`Nombre del rol ${p.name}`}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }}
            onBlur={(e) => { const next = e.target.value.trim(); if (next && next !== p.name) attempt(() => api('/positions/' + p.id, { method: 'PATCH', body: { name: next } })) }} />
          <label className="check"><input key={p.manages} type="checkbox" defaultChecked={!!p.manages} aria-label={`${p.name} gestiona el equipo`}
            onChange={(e) => attempt(() => api('/positions/' + p.id, { method: 'PATCH', body: { manages: e.target.checked } }))} />Gestiona el equipo</label>
          <button type="button" aria-label={`Borrar rol ${p.name}`} onClick={() => {
            if (confirm(`¿Borrar el rol "${p.name}"? Nadie sale de su equipo.`)) attempt(() => api('/positions/' + p.id, { method: 'DELETE' }))
          }}>Borrar</button>
        </div>
      ))}
      <div className="row">
        <input value={positionName} maxLength={40} placeholder="Nuevo rol, p. ej. Team Leader" aria-label="Nuevo rol" onChange={(e) => setPositionName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addPosition() } }} />
        <button type="button" onClick={addPosition}>Añadir rol</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </Dialog>
  )
}
