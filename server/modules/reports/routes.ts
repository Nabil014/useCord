// The report of each day and how the team is going. Everyone in the team sees both.
import type { Router } from 'express'
import * as input from '../../../shared/schema.ts'
import type { Report, TeamDay } from '../../../shared/schema.ts'
import { DAY } from '../../core/crypto.ts'
import type { Context } from '../../core/context.ts'
import { json, need, parse } from '../../core/http.ts'

export function reportRoutes(api: Router, ctx: Context) {
  const { all, run, teamChanged } = ctx

  api.get('/team/:day', (req, res) => {
    const { day } = parse(input.reportDay, req.params)
    const waiting = all<TeamDay['waiting'][number]>(`SELECT r.id, r.kind, r.from_id "from", r.to_id "to", r.created FROM requests r
      JOIN users f ON f.id = r.from_id AND f.disabled = 0 JOIN users t ON t.id = r.to_id AND t.disabled = 0
      WHERE r.status IN ('waiting', 'reviewing') ORDER BY r.created`)
    const due = all<TeamDay['due'][number]>(`SELECT t.id, t.user_id userId, t.text, t.due FROM tasks t JOIN users u ON u.id = t.user_id AND u.disabled = 0
      WHERE t.done IS NULL AND t.due <= ? ORDER BY t.due, t.created`, day)
    const reports = all<Omit<Report, 'did'> & { did: string }>(`SELECT r.user_id userId, r.day, r.did, r.next, r.blocked, r.updated FROM reports r
      JOIN users u ON u.id = r.user_id AND u.disabled = 0 WHERE r.day = ? ORDER BY r.created`, day)
    res.json({ waiting, due, reports: reports.map((r) => ({ ...r, did: JSON.parse(r.did) })) } satisfies TeamDay)
  })

  api.put('/reports/:day', json, (req, res) => {
    const { day } = parse(input.reportDay, req.params), { did, next, blocked } = parse(input.report, req.body)
    // The day is the one on each person's clock, so it can be the one before or after the server's.
    need(Math.abs(Date.parse(day) + DAY / 2 - Date.now()) < 2 * DAY, 400, 'Solo se puede enviar el reporte de estos días.')
    const now = Date.now()
    run(`INSERT INTO reports (user_id, day, did, next, blocked, created, updated) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT (user_id, day) DO UPDATE SET did = excluded.did, next = excluded.next, blocked = excluded.blocked, updated = excluded.updated`,
      req.user.id, day, JSON.stringify(did), next, blocked, now, now)
    teamChanged()
    res.json({ userId: req.user.id, day, did, next, blocked, updated: now } satisfies Report)
  })
}
