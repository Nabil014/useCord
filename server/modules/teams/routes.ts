// Teams, called `roles` in the database and the API.
import { randomUUID } from 'node:crypto'
import type { Request, Router } from 'express'
import * as input from '../../../shared/schema.ts'
import { need, parse, json, admin } from '../../core/http.ts'
import type { Context } from '../../core/context.ts'

export function teamRoutes(api: Router, ctx: Context) {
  const { one, run, teamsLedBy, roles, members, nameOf, log, broadcast, membersChanged, accessChanged } = ctx

  const roleName = (name: string, except = '') =>
    need(!one('SELECT 1 FROM roles WHERE name = ? AND id != ?', name, except), 409, 'Ya hay un equipo con ese nombre.')
  api.post('/roles', admin, json, (req, res) => {
    const { name } = parse(input.named, req.body)
    roleName(name)
    const id = randomUUID()
    run('INSERT INTO roles VALUES (?,?)', id, name)
    log(req, 'Creó un equipo', name)
    broadcast({ t: 'roles', roles: roles() })
    res.status(201).json({ id, name })
  })
  api.patch('/roles/:id', admin, json, (req, res) => {
    const { id } = parse(input.byId, req.params)
    const { name } = parse(input.named, req.body)
    roleName(name, id)
    need(run('UPDATE roles SET name = ? WHERE id = ?', name, id).changes, 404, 'Ese equipo ya no existe.')
    log(req, 'Renombró un equipo', name)
    broadcast({ t: 'roles', roles: roles() })
    res.json({ ok: true })
  })
  api.delete('/roles/:id', admin, async (req, res) => {
    const { id } = parse(input.byId, req.params)
    log(req, 'Borró un equipo', nameOf('roles', id))
    run('DELETE FROM roles WHERE id = ?', id)
    broadcast({ t: 'roles', roles: roles() })
    broadcast({ t: 'members', members: members() })
    await accessChanged()
    res.json({ ok: true })
  })

  // A leader adds people to their team and takes them out. Roles are given by administrators only.
  const teamMember = (req: Request) => {
    const { id: team, user } = parse(input.participant, req.params)
    need(req.user.admin || teamsLedBy(req.user.id).includes(team), 403, 'No llevas ese equipo.')
    need(one('SELECT 1 FROM roles WHERE id = ?', team), 404, 'Ese equipo ya no existe.')
    need(one('SELECT 1 FROM users WHERE id = ? AND disabled = 0', user), 404, 'Esa persona ya no está.')
    return { team, user }
  }
  const teamChanged = async (req: Request, action: string, team: string, user: string) => {
    log(req, action, `${nameOf('users', user)}: ${nameOf('roles', team)}`)
    membersChanged()
    await accessChanged()
  }
  api.put('/roles/:id/members/:user', async (req, res) => {
    const { team, user } = teamMember(req)
    if (run('INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?,?)', user, team).changes) await teamChanged(req, 'Añadió a un equipo', team, user)
    res.json({ ok: true })
  })
  api.delete('/roles/:id/members/:user', async (req, res) => {
    const { team, user } = teamMember(req)
    need(req.user.admin || !one('SELECT 1 FROM user_roles ur JOIN positions p ON p.id = ur.position_id WHERE ur.user_id = ? AND ur.role_id = ? AND p.manages = 1', user, team),
      403, 'Solo un administrador puede quitar a quien lleva el equipo.')
    if (run('DELETE FROM user_roles WHERE user_id = ? AND role_id = ?', user, team).changes) await teamChanged(req, 'Quitó de un equipo', team, user)
    res.json({ ok: true })
  })
}
