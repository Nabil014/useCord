// What someone is in each team.
import type { Member, Position, Role } from '../../shared/schema.ts'

export const leads = (member: Member, team: string, positions: Position[]) => !!positions.find((p) => p.id === member.positions[team])?.manages

export const teamsOf = (m: Member, roles: Role[], positions: Position[]) => roles.filter((r) => m.roles.includes(r.id))
  .map((r) => [r.name, positions.find((p) => p.id === m.positions[r.id])?.name].filter(Boolean).join(' · '))
