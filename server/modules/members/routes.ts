// What an administrator does with someone's account.
import { randomBytes } from 'node:crypto'
import type { Router } from 'express'
import * as input from '../../../shared/schema.ts'
import { need, parse, json, admin } from '../../core/http.ts'
import { DAY, sha } from '../../core/crypto.ts'
import type { Context } from '../../core/context.ts'

export function memberRoutes(api: Router, ctx: Context) {
  const { one, all, run, members, nameOf, log, clients, broadcast, sendLayout, enforceRooms, accessChanged, removeSecondStep } = ctx

  // What an administrator can do to someone else's account is always written down.
  api.post('/members/:id/reset', admin, (req, res) => {
    const { id } = parse(input.byId, req.params)
    need(id !== req.user.id, 400, 'Cambia tu contraseña desde «Mi cuenta».')
    need(one('SELECT 1 FROM users WHERE id = ? AND disabled = 0', id), 404, 'Esa persona ya no está.')
    const code = randomBytes(24).toString('base64url')
    run('DELETE FROM resets WHERE user_id = ? OR expires < ?', id, Date.now())
    run('INSERT INTO resets VALUES (?,?,?)', sha(code), id, Date.now() + DAY)
    log(req, 'Creó un enlace de recuperación', nameOf('users', id))
    res.status(201).json({ code })
  })
  api.delete('/members/:id/2fa', admin, (req, res) => {
    const { id } = parse(input.byId, req.params)
    removeSecondStep(id)
    log(req, 'Quitó la verificación en dos pasos', nameOf('users', id))
    res.json({ ok: true })
  })

  api.put('/members/:id/roles', admin, json, async (req, res) => {
    const { id } = parse(input.byId, req.params)
    const { roles: ids, positions: chosen = {} } = parse(input.memberRoles, req.body)
    need(one('SELECT 1 FROM users WHERE id = ? AND disabled = 0', id), 404, 'Esa persona ya no está.')
    for (const role of ids) need(one('SELECT 1 FROM roles WHERE id = ?', role), 400, 'Ese equipo ya no existe.')
    for (const position of Object.values(chosen)) need(!position || one('SELECT 1 FROM positions WHERE id = ?', position), 400, 'Ese rol ya no existe.')
    const before = new Map(all<{ role: string; position: string | null }>('SELECT role_id role, position_id position FROM user_roles WHERE user_id = ?', id)
      .map((r) => [r.role, r.position]))
    run('DELETE FROM user_roles WHERE user_id = ?', id)
    const teams = [...new Set(ids)].map((team) => ({ team, position: chosen[team] !== undefined ? chosen[team] : before.get(team) ?? null }))
    for (const t of teams) run('INSERT INTO user_roles (user_id, role_id, position_id) VALUES (?,?,?)', id, t.team, t.position)
    const summary = teams.map((t) => nameOf('roles', t.team) + (t.position ? ` (${nameOf('positions', t.position)})` : '')).join(', ')
    log(req, 'Cambió los equipos de una persona', `${nameOf('users', id)}: ${summary || 'ninguno'}`)
    broadcast({ t: 'members', members: members() })
    await accessChanged()
    res.json({ ok: true })
  })

  api.delete('/members/:id', admin, async (req, res) => {
    const { id } = parse(input.byId, req.params)
    need(id !== req.user.id, 400, 'No puedes expulsarte a ti mismo.')
    run('UPDATE users SET disabled = 1 WHERE id = ?', id)
    run('DELETE FROM sessions WHERE user_id = ?', id)
    for (const ws of clients()) if (ws.userId === id) ws.close(4001)
    log(req, 'Expulsó a una persona', nameOf('users', id))
    await enforceRooms() // A disabled account sees no channel.
    broadcast({ t: 'members', members: members() })
    sendLayout() // Their groups lose a name.
    res.json({ ok: true })
  })
}
