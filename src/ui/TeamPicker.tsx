import type { Role } from '../../shared/schema.ts'
import { Check } from './Field.tsx'
import { Hint } from './Text.tsx'

export function Teams({ roles, selected }: { roles: Role[]; selected: string[] }) {
  if (!roles.length) return <Hint>Todavía no hay equipos. Créalos con «Equipos», en la lista de miembros.</Hint>
  return <>{roles.map((r) => (
    <Check key={r.id} name="roles" value={r.id} defaultChecked={selected.includes(r.id)}>{r.name}</Check>
  ))}</>
}
