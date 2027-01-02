// The record of actions and the invites.
import { randomBytes } from 'node:crypto'
import type { Router } from 'express'
import * as input from '../../../shared/schema.ts'
import type { LogEntry } from '../../../shared/schema.ts'
import { parse, json, admin } from '../../core/http.ts'
import { DAY } from '../../core/crypto.ts'
import type { Context } from '../../core/context.ts'

export function adminRoutes(api: Router, ctx: Context) {
  const { all, run, log } = ctx

  api.get('/audit', admin, (req, res) => {
    const before = parse(input.logPage, req.query).before ?? Number.MAX_SAFE_INTEGER
    res.json(all<LogEntry>(`SELECT a.id, u.name actor, a.action, a.target, a.created FROM audit a
      JOIN users u ON u.id = a.actor_id WHERE a.id < ? ORDER BY a.id DESC LIMIT 100`, before))
  })

  api.post('/invites', admin, json, (req, res) => {
    const { uses } = parse(input.newInvite, req.body)
    const code = randomBytes(9).toString('base64url')
    run('INSERT INTO invites (code, uses_left, expires, created_by) VALUES (?,?,?,?)', code, uses, Date.now() + 7 * DAY, req.user.id)
    log(req, 'Creó una invitación', `${uses} usos`)
    res.status(201).json({ code, uses })
  })
}
