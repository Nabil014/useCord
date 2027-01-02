// What is left of each meeting, and the log of everything that was decided.
import type { Request, Router } from 'express'
import * as input from '../../../shared/schema.ts'
import type { Summary } from '../../../shared/transcription.ts'
import { json, need, parse } from '../../core/http.ts'
import type { Context } from '../../core/context.ts'

export function meetingRecordRoutes(api: Router, ctx: Context) {
  const { one, all, run, tell, channelFor, canManage, notifyPerson, teamChanged, meetings } = ctx

  const reading = (req: Request) => {
    const m = meetings.readable(req.user.id, parse(input.byId, { id: req.params.id }).id)
    need(m, 404, 'Esa reunión ya no existe.')
    return m
  }
  const managed = (userId: string, channelId: string | null) => { const c = channelId && channelFor(userId, channelId); return !!c && canManage(userId, c) }
  /** Who was there, or runs the room. Also while it goes on. */
  const correcting = (req: Request) => {
    const m = reading(req)
    need(meetings.attended(m.id, req.user.id) || managed(req.user.id, m.channel_id), 403, 'Solo la corrige quien estuvo en la reunión.')
    return m
  }

  api.get('/meetings', (req, res) => {
    res.json(meetings.briefs(req.user.id, 'm.ended > ? ORDER BY m.ended DESC LIMIT 60', Date.now() - input.MISSED_MS))
  })
  api.get('/decisions', (req, res) => {
    const list = all<input.Decision & { place: string }>(`SELECT d.id, d.meeting_id meetingId, d.text, d.why, d.discarded, d.created, d.user_id userId, m.place
      FROM decisions d JOIN meetings m ON m.id = d.meeting_id LEFT JOIN channels c ON c.id = m.channel_id WHERE ${meetings.READS} ORDER BY d.created DESC, d.rowid DESC LIMIT 300`, req.user.id, req.user.id)
    res.json(list.map((d): input.LoggedDecision => ({ ...d, people: meetings.attendees(d.meetingId).map((p) => p.id) })))
  })
  api.get('/meetings/:id', (req, res) => {
    const m = reading(req), brief = meetings.briefs(req.user.id, 'm.id = ?', m.id)[0]
    need(brief, 409, 'Esa reunión no ha terminado.')
    const whole: input.Meeting = {
      ...brief, summary: m.summary ? JSON.parse(m.summary) as Summary : null, notes: m.notes, board: m.board && m.channel_id ? JSON.parse(m.board) as unknown[] : null,
      decisions: meetings.decisionsOf(m.id), tasks: meetings.tasksOf(m.id), sent: m.sent,
      files: all<{ id: string }>('SELECT file_id id FROM meeting_files WHERE meeting_id = ? ORDER BY rowid', m.id).map((f) => f.id),
      editable: brief.attended || managed(req.user.id, m.channel_id),
    }
    res.json(whole)
  })
  /** They have read what they missed. */
  api.put('/meetings/:id/seen', (req, res) => {
    run('INSERT INTO meeting_people VALUES (?,?,0,?) ON CONFLICT DO UPDATE SET seen = excluded.seen', reading(req).id, req.user.id, Date.now())
    res.json({ ok: true })
  })
  /** Tells everyone who was there that it is ready to read. */
  api.post('/meetings/:id/send', (req, res) => {
    const m = correcting(req)
    need(m.ended, 409, 'Esa reunión no ha terminado.')
    need(!m.sent, 409, 'El resumen ya se envió.')
    run('UPDATE meetings SET sent = ? WHERE id = ?', Date.now(), m.id)
    const title = meetings.titleOf(m)
    for (const p of meetings.attendees(m.id)) {
      if (p.id === req.user.id || !meetings.readable(p.id, m.id)) continue
      tell(p.id, { t: 'meeting-sent', id: m.id, title, by: req.user.name })
      notifyPerson(p.id, { title: `${req.user.name} envió el resumen`, body: title, tag: m.id, path: '/' })
    }
    meetings.saved(m.id)
    res.json({ ok: true })
  })
  api.delete('/meetings/:id', (req, res) => {
    const m = reading(req)
    need(m.ended && managed(req.user.id, m.channel_id), 403, 'Solo la borra quien administra la sala.')
    run('DELETE FROM meetings WHERE id = ?', m.id)
    ctx.broadcast({ t: 'meeting-saved', id: m.id, channelId: m.channel_id! }, m.channel_id!)
    res.json({ ok: true })
  })

  api.post('/meetings/:id/decisions', json, (req, res) => {
    const m = correcting(req)
    meetings.addDecision(m.id, req.user.id, parse(input.newDecision, req.body))
    meetings.saved(m.id)
    res.status(201).json({ ok: true })
  })
  api.delete('/meetings/:id/decisions/:part', (req, res) => {
    const m = correcting(req)
    run('DELETE FROM decisions WHERE id = ? AND meeting_id = ?', parse(input.meetingPart, req.params).part, m.id)
    meetings.saved(m.id)
    res.json({ ok: true })
  })
  /** Only people who can read it get something to do from it. */
  const reader = (m: { id: string }, to: string) => need(meetings.readable(to, m.id), 400, 'Esa persona no puede ver esta reunión.')
  api.post('/meetings/:id/tasks', json, (req, res) => {
    const m = correcting(req), { text, to } = parse(input.newMeetingTask, req.body)
    if (to) reader(m, to)
    meetings.addTask(m.id, req.user.id, text, to)
    meetings.saved(m.id)
    res.status(201).json({ ok: true })
  })
  const part = (req: Request) => {
    const m = correcting(req), { part: id } = parse(input.meetingPart, req.params)
    const found = one<{ id: string; text: string; task: string | null; owner: string | null }>(`SELECT mt.id, coalesce(t.text, mt.text) text, mt.task_id task, t.user_id owner
      FROM meeting_tasks mt LEFT JOIN tasks t ON t.id = mt.task_id WHERE mt.id = ? AND mt.meeting_id = ?`, id, m.id)
    need(found, 404, 'Ese pendiente ya no está.')
    return { m, found }
  }
  /** Takes it out of the list of whoever had it. */
  const takeBack = (task: string, owner: string) => {
    run('DELETE FROM tasks WHERE id = ?', task)
    tell(owner, { t: 'task-deleted', id: task })
    teamChanged()
  }
  api.put('/meetings/:id/tasks/:part', json, (req, res) => {
    const { m, found } = part(req), { to } = parse(input.assignTask, req.body)
    reader(m, to)
    if (to !== found.owner) {
      const task = meetings.give(req.user.id, to, found.text)
      run('UPDATE meeting_tasks SET task_id = ?, text = ? WHERE id = ?', task, found.text, found.id)
      if (found.task) takeBack(found.task, found.owner!)
      if (to !== req.user.id) notifyPerson(to, { title: `${req.user.name} te dejó un pendiente`, body: found.text, tag: task, path: '/' })
      meetings.saved(m.id)
    }
    res.json({ ok: true })
  })
  api.delete('/meetings/:id/tasks/:part', (req, res) => {
    const { m, found } = part(req)
    run('DELETE FROM meeting_tasks WHERE id = ?', found.id)
    if (found.task) takeBack(found.task, found.owner!)
    meetings.saved(m.id)
    res.json({ ok: true })
  })
}
