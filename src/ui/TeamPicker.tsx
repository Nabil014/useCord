import type { Role } from '../../shared/schema.ts'

export function Teams({ roles, selected }: { roles: Role[]; selected: string[] }) {
  if (!roles.length) return <p className="hint">Todavía no hay equipos. Créalos con «Equipos», en la lista de miembros.</p>
  return <>{roles.map((r) => (
    <label key={r.id} className="check"><input type="checkbox" name="roles" value={r.id} defaultChecked={selected.includes(r.id)} />{r.name}</label>
  ))}</>
}
