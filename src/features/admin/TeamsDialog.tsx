import { useState } from 'react'
import type { Position, Role } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { Button } from '../../ui/Button.tsx'
import { cn } from '../../ui/cn.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { box, Check } from '../../ui/Field.tsx'
import { ErrorText, Hint } from '../../ui/Text.tsx'

const row = 'flex items-center gap-2'
const field = cn(box, 'w-auto min-w-0 flex-1')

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
    <Dialog title="Equipos y roles" size="lg" onClose={onClose}>
      <h3 className="font-bold">Equipos</h3>
      {roles.map((r) => (
        <div className={row} key={r.id}>
          <input data-slot="input" className={field} defaultValue={r.name} maxLength={40} aria-label={`Nombre del equipo ${r.name}`}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }}
            onBlur={(e) => { const next = e.target.value.trim(); if (next && next !== r.name) attempt(() => api('/roles/' + r.id, { method: 'PATCH', body: { name: next } })) }} />
          <Button onClick={() => {
            if (confirm(`¿Borrar el equipo "${r.name}"? Sus miembros perderán el acceso a sus canales privados.`)) attempt(() => api('/roles/' + r.id, { method: 'DELETE' }))
          }}>Borrar</Button>
        </div>
      ))}
      <div className={row}>
        <input data-slot="input" className={field} value={name} maxLength={40} placeholder="Nuevo equipo" aria-label="Nuevo equipo" onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
        <Button onClick={add}>Añadir</Button>
      </div>
      <h3 className="mt-2 font-bold">Roles dentro de un equipo</h3>
      <Hint>Con «Gestiona el equipo», quien tenga el rol añade y quita miembros, crea y edita sus canales privados y modera sus salas.</Hint>
      {positions.map((p) => (
        <div className={cn(row, 'flex-wrap justify-between')} key={p.id}>
          <input data-slot="input" className={cn(field, 'max-sm:basis-full')} key={p.name} defaultValue={p.name} maxLength={40} aria-label={`Nombre del rol ${p.name}`}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }}
            onBlur={(e) => { const next = e.target.value.trim(); if (next && next !== p.name) attempt(() => api('/positions/' + p.id, { method: 'PATCH', body: { name: next } })) }} />
          <Check key={p.manages} defaultChecked={!!p.manages} aria-label={`${p.name} gestiona el equipo`}
            onChange={(e) => attempt(() => api('/positions/' + p.id, { method: 'PATCH', body: { manages: e.target.checked } }))}>Gestiona el equipo</Check>
          <Button aria-label={`Borrar rol ${p.name}`} onClick={() => {
            if (confirm(`¿Borrar el rol "${p.name}"? Nadie sale de su equipo.`)) attempt(() => api('/positions/' + p.id, { method: 'DELETE' }))
          }}>Borrar</Button>
        </div>
      ))}
      <div className={row}>
        <input data-slot="input" className={field} value={positionName} maxLength={40} placeholder="Nuevo rol, p. ej. Team Leader" aria-label="Nuevo rol" onChange={(e) => setPositionName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addPosition() } }} />
        <Button onClick={addPosition}>Añadir rol</Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </Dialog>
  )
}
