// Opening the office: its name, and a team with its room for each one asked for.
import { randomUUID } from 'node:crypto'
import type { Router } from 'express'
import * as input from '../../../shared/schema.ts'
import { parse, json, admin } from '../../core/http.ts'
import type { Context } from '../../core/context.ts'
import { nextPosition } from '../channels/positions.ts'

export function officeRoutes(api: Router, ctx: Context) {
  const { db, one, run, together, serverProfile, roles, log, broadcast, sendLayout } = ctx

  // What is already there stays as it is, so asking for it twice adds nothing.
  api.post('/office', admin, json, (req, res) => {
    const { name, teams } = parse(input.office, req.body)
    together(() => {
      const channel = (title: string, type: 'text' | 'voice', mode: input.ChannelMode) => {
        if (one('SELECT 1 FROM channels WHERE name = ? COLLATE NOCASE AND type = ? AND direct = 0', title, type)) return
        run('INSERT INTO channels (id, name, type, created, position, mode) VALUES (?,?,?,?,?,?)', randomUUID(), title, type, Date.now(), nextPosition(db, 'channels'), mode)
      }
      run('UPDATE server_profile SET name = ?', name)
      channel('Anuncios', 'text', 'announce')
      for (const team of teams) {
        run('INSERT OR IGNORE INTO roles VALUES (?,?)', randomUUID(), team)
        channel(team, 'voice', 'open')
      }
      log(req, 'Preparó la oficina', [name, ...teams].join(', '))
    })
    broadcast({ t: 'server', server: serverProfile() })
    broadcast({ t: 'roles', roles: roles() })
    sendLayout()
    res.json({ ok: true })
  })
}
