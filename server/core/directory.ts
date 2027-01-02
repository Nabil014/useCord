import type { Request } from 'express'
import type { Member, Position, Role, ServerProfile } from '../../shared/schema.ts'
import type { Db } from './db.ts'

/** The server itself, its people and their teams. */
export function createDirectory({ one, all, run }: Db) {
  const roles = () => all<Role>('SELECT id, name FROM roles ORDER BY name')
  const positions = () => all<Position>('SELECT id, name, manages FROM positions ORDER BY name')
  const members = (): Member[] => {
    const links = all<{ user: string; role: string; position: string | null }>('SELECT user_id user, role_id role, position_id position FROM user_roles')
    return all<Member>('SELECT id, name, admin, status, availability, CASE WHEN focus_until > ? THEN focus_until END focus, avatar, banner, color, accent, lettering, frame, totp IS NOT NULL twoStep FROM users WHERE disabled = 0 ORDER BY name', Date.now())
      .map((m) => {
        const mine = links.filter((l) => l.user === m.id)
        return { ...m, roles: mine.map((l) => l.role), positions: Object.fromEntries(mine.flatMap((l) => (l.position ? [[l.role, l.position]] : []))) }
      })
  }

  const serverProfile = () => one<ServerProfile>('SELECT name, CASE WHEN photo IS NULL THEN 0 ELSE revision END avatar, theme FROM server_profile')!

  const nameOf = (table: 'users' | 'channels' | 'categories' | 'roles' | 'positions', id: string) =>
    one<{ name: string }>(`SELECT name FROM ${table} WHERE id = ?`, id)?.name ?? ''

  /** What is written in the record of actions. */
  const log = (req: Request, action: string, target = '') =>
    run('INSERT INTO audit (actor_id, action, target, created) VALUES (?,?,?,?)', req.user.id, action, target, Date.now())

  return { roles, positions, members, serverProfile, nameOf, log }
}
export type Directory = ReturnType<typeof createDirectory>
