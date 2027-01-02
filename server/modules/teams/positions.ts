// What each person is in a team, called `positions` in the database and the API.
import { randomUUID } from 'node:crypto'
import type { Router } from 'express'
import * as input from '../../../shared/schema.ts'
import type { Position } from '../../../shared/schema.ts'
import { need, parse, json, admin } from '../../core/http.ts'
import type { Context } from '../../core/context.ts'

export function positionRoutes(api: Router, ctx: Context) {
  const { one, run, positions, nameOf, log, broadcast, sendLayout, membersChanged } = ctx

  const positionName = (name: string, except = '') =>
    need(!one('SELECT 1 FROM positions WHERE name = ? AND id != ?', name, except), 409, 'Ya hay un rol con ese nombre.')
  /** A role's powers change what people see they can do. */
  const positionsChanged = () => {
    broadcast({ t: 'positions', positions: positions() })
    membersChanged()
    sendLayout()
  }
  api.post('/positions', admin, json, (req, res) => {
    const { name, manages } = parse(input.newPosition, req.body)
    positionName(name)
    const id = randomUUID()
    run('INSERT INTO positions VALUES (?,?,?)', id, name, Number(manages))
    log(req, 'Creó un rol', manages ? `${name} (gestiona el equipo)` : name)
    positionsChanged()
    res.status(201).json({ id, name, manages: Number(manages) })
  })
  api.patch('/positions/:id', admin, json, (req, res) => {
    const { id } = parse(input.byId, req.params)
    const changes = parse(input.positionChanges, req.body)
    const old = one<Position>('SELECT * FROM positions WHERE id = ?', id)
    need(old, 404, 'Ese rol ya no existe.')
    if (changes.name) positionName(changes.name, id)
    const next = { name: changes.name ?? old.name, manages: Number(changes.manages ?? old.manages) }
    run('UPDATE positions SET name = ?, manages = ? WHERE id = ?', next.name, next.manages, id)
    log(req, 'Editó un rol', `${next.name}${next.manages ? ' (gestiona el equipo)' : ''}`)
    positionsChanged()
    res.json({ ok: true })
  })
  api.delete('/positions/:id', admin, (req, res) => {
    const { id } = parse(input.byId, req.params)
    log(req, 'Borró un rol', nameOf('positions', id))
    run('DELETE FROM positions WHERE id = ?', id)
    positionsChanged()
    res.json({ ok: true })
  })
}
