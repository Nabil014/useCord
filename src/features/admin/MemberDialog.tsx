// Someone's teams and account, for whoever manages them.
import { useState } from 'react'
import type { Member, Position, Role } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { leads } from '../../lib/teams.ts'
import { Button } from '../../ui/Button.tsx'
import { cn } from '../../ui/cn.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { box, Check, Fieldset } from '../../ui/Field.tsx'
import { ErrorText, Hint } from '../../ui/Text.tsx'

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
        <Check key={r.id} name="roles" value={r.id} defaultChecked={member.roles.includes(r.id)} disabled={leads(member, r.id, positions)}>
          {r.name}{leads(member, r.id, positions) && ' (lo lleva: solo un administrador puede quitarlo)'}
        </Check>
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
      {!roles.length && <Hint>Todavía no hay equipos. Créalos con «Equipos», en la lista de miembros.</Hint>}
      {roles.map((r) => (
        <div className="flex min-h-11 items-center justify-between gap-3" key={r.id}>
          <Check checked={teams.includes(r.id)} onChange={(e) => setTeams(e.target.checked ? [...teams, r.id] : teams.filter((t) => t !== r.id))}>{r.name}</Check>
          {teams.includes(r.id) && !!positions.length && <select data-slot="input" className={cn(box, 'h-10 w-auto max-w-1/2 px-2.5 pointer-coarse:h-11')} name={'position-' + r.id} aria-label={`Rol en ${r.name}`} defaultValue={member.positions[r.id] ?? ''}>
            <option value="">Sin rol</option>
            {positions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>}
        </div>
      ))}
      {!self && <Fieldset legend={`Cuenta de ${member.name}`}>
        <Button size="sm" onClick={() => attempt(async () => {
          const { code } = await api<{ code: string }>(`/members/${member.id}/reset`, { method: 'POST' })
          setLink(`${location.origin}/#reset=${code}`)
        })}>Crear enlace de recuperación</Button>
        {link && <div className="grid gap-1.5"><Hint>Envíaselo solo a esa persona. Sirve una vez, durante 24 horas.</Hint>
          <input data-slot="input" readOnly value={link} className={box} aria-label="Enlace de recuperación" onFocus={(e) => e.target.select()} /></div>}
        {!!member.twoStep && <Button size="sm" onClick={() => {
          if (confirm(`¿Quitar la verificación en dos pasos de ${member.name}? Hazlo solo si confirmaste que es esa persona.`)) {
            attempt(() => api(`/members/${member.id}/2fa`, { method: 'DELETE' }))
          }
        }}>Quitar verificación en dos pasos</Button>}
        <ErrorText>{message}</ErrorText>
      </Fieldset>}
    </Dialog>
  )
}
