// Someone's teams and account, for whoever manages them.
import { useState } from 'react'
import type { Member, Position, Role } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { leads } from '../../lib/teams.ts'
import { Dialog } from '../../ui/Dialog.tsx'

/** For a team leader: who is in their teams. Roles are given by administrators. */
export function TeamMemberDialog({ member, roles, positions, onClose }: { member: Member; roles: Role[]; positions: Position[]; onClose: () => void }) {
  return (
    <Dialog title={`Equipos de ${member.name}`} onClose={onClose} onSave={async (data) => {
      const wanted = data.getAll('roles')
      for (const r of roles) {
        if (wanted.includes(r.id) !== member.roles.includes(r.id) && !leads(member, r.id, positions)) {
          await api(`/roles/${r.id}/members/${member.id}`, { method: wanted.includes(r.id) ? 'PUT' : 'DELETE' })
        }
      }
    }}>
      {roles.map((r) => (
        <label key={r.id} className="check">
          <input type="checkbox" name="roles" value={r.id} defaultChecked={member.roles.includes(r.id)} disabled={leads(member, r.id, positions)} />
          {r.name}{leads(member, r.id, positions) && ' (lo lleva: solo un administrador puede quitarlo)'}
        </label>
      ))}
    </Dialog>
  )
}

export function MemberDialog({ member, self, roles, positions, onClose }: { member: Member; self: boolean; roles: Role[]; positions: Position[]; onClose: () => void }) {
  const [teams, setTeams] = useState(member.roles)
  const [link, setLink] = useState('')
  const [message, setMessage] = useState('')
  const attempt = async (work: () => Promise<unknown>) => { setMessage(''); try { await work() } catch (e) { setMessage(messageOf(e)) } }
  return (
    <Dialog title={`Gestionar a ${member.name}`} onClose={onClose}
      onSave={(data) => api(`/members/${member.id}/roles`, { method: 'PUT',
        body: { roles: teams, positions: Object.fromEntries(teams.map((t) => [t, String(data.get('position-' + t) ?? '') || null])) } })}>
      {!roles.length && <p className="hint">Todavía no hay equipos. Créalos con «Equipos», en la lista de miembros.</p>}
      {roles.map((r) => (
        <div className="row team" key={r.id}>
          <label className="check"><input type="checkbox" checked={teams.includes(r.id)}
            onChange={(e) => setTeams(e.target.checked ? [...teams, r.id] : teams.filter((t) => t !== r.id))} />{r.name}</label>
          {teams.includes(r.id) && !!positions.length && <select name={'position-' + r.id} aria-label={`Rol en ${r.name}`} defaultValue={member.positions[r.id] ?? ''}>
            <option value="">Sin rol</option>
            {positions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>}
        </div>
      ))}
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
