// What people do in a room while they meet: a template, notes, cards, polls, a timer and reactions.
import { randomUUID } from 'node:crypto'
import express, { type Request, type Router } from 'express'
import * as input from '../../../shared/schema.ts'
import { mergeText } from '../../../shared/mergeText.ts'
import { json, need, parse } from '../../core/http.ts'
import type { Context } from '../../core/context.ts'

/** At most this many reactions for each person in that time: enough to cheer, not to cover the screen. */
const REACTIONS = 15, REACTIONS_MS = 10_000

export function meetingRoutes(api: Router, ctx: Context) {
  const { one, all, run, visible, enter, canManage, clients, send, broadcast, meetings, inRoom } = ctx

  /** A room of the team that this person sees. Private calls don't have any of this. */
  const room = (req: Request) => visible(req.user.id, parse(input.byId, req.params).id, 'voice')
  /** And where they are right now. */
  const inside = (req: Request) => {
    const channel = room(req)
    need(inRoom(channel.id, req.user.id), 409, 'Primero entra en la sala.')
    return channel
  }

  api.get('/voice/:id/meeting', (req, res) => {
    const { id } = room(req)
    const work: input.RoomWork = {
      live: meetings.liveOf(id), notes: meetings.notesOf(id), cards: meetings.cardsOf(id), pending: meetings.pendingOf(id),
      past: meetings.briefs(req.user.id, 'm.channel_id = ? ORDER BY m.started DESC LIMIT 5', id),
    }
    res.json(work)
  })
  api.post('/voice/:id/meeting', json, (req, res) => {
    const channel = inside(req), { template } = parse(input.startTemplate, req.body)
    const m = meetings.ensure(channel)
    run('UPDATE meetings SET template = ?, template_at = ?, topic = 0 WHERE id = ?', template, Date.now(), m.id)
    meetings.prepareBoard(channel.id, template)
    meetings.changed(channel.id)
    res.status(201).json(meetings.liveOf(channel.id))
  })
  api.patch('/voice/:id/meeting', json, (req, res) => {
    const channel = inside(req), { topic } = parse(input.setTopic, req.body), m = meetings.running(channel.id)
    need(m?.template && topic < input.TEMPLATES[m.template].topics.length, 409, 'Esta reunión no tiene ese tema.')
    run('UPDATE meetings SET topic = ? WHERE id = ?', topic, m.id)
    meetings.changed(channel.id)
    res.json({ ok: true })
  })
  /** For everyone: only who runs the room. The others just leave. */
  api.delete('/voice/:id/meeting', (req, res) => {
    const channel = room(req)
    need(canManage(req.user.id, channel), 403, 'Solo quien administra la sala puede terminar la reunión para todos.')
    need(inRoom(channel.id), 409, 'No hay nadie en la sala.')
    meetings.finish(meetings.ensure(channel), req.user.id)
    res.json({ ok: true })
  })

  api.put('/voice/:id/timer', json, (req, res) => {
    const channel = inside(req), total = parse(input.startTimer, req.body).minutes * 60_000
    run('UPDATE meetings SET timer_ends = ?, timer_total = ? WHERE id = ?', Date.now() + total, total, meetings.ensure(channel).id)
    meetings.changed(channel.id)
    res.json({ ok: true })
  })
  api.delete('/voice/:id/timer', (req, res) => {
    const channel = inside(req)
    run('UPDATE meetings SET timer_ends = NULL WHERE channel_id = ? AND ended IS NULL', channel.id)
    meetings.changed(channel.id)
    res.json({ ok: true })
  })

  /** Something decided out loud, written down while it is fresh. */
  api.post('/voice/:id/decisions', json, (req, res) => {
    const channel = inside(req), decision = parse(input.newDecision, req.body)
    meetings.addDecision(meetings.ensure(channel).id, req.user.id, decision)
    res.status(201).json({ ok: true })
  })

  const openPoll = (channelId: string) => {
    const m = meetings.running(channelId), poll = m && meetings.pollOf(m.id)
    need(m && poll && !poll.closed, 409, 'No hay ninguna votación abierta.')
    return { m, poll }
  }
  api.post('/voice/:id/poll', json, (req, res) => {
    const channel = inside(req), { question, options } = parse(input.newPoll, req.body), m = meetings.ensure(channel)
    need(meetings.pollOf(m.id)?.closed !== false, 409, 'Ya hay una votación abierta. Termínala antes.')
    run('INSERT INTO polls (id, meeting_id, user_id, question, options) VALUES (?,?,?,?,?)', randomUUID(), m.id, req.user.id, question, JSON.stringify(options))
    meetings.changed(channel.id)
    res.status(201).json({ ok: true })
  })
  api.put('/voice/:id/poll/vote', json, (req, res) => {
    const channel = inside(req), { option } = parse(input.vote, req.body), { poll } = openPoll(channel.id)
    need(option < poll.options.length, 400, 'Esa opción no existe.')
    run('INSERT INTO poll_votes VALUES (?,?,?) ON CONFLICT DO UPDATE SET option = excluded.option', poll.id, req.user.id, option)
    meetings.changed(channel.id)
    res.json({ ok: true })
  })
  api.delete('/voice/:id/poll', (req, res) => {
    const channel = inside(req), { m, poll } = openPoll(channel.id)
    need(poll.userId === req.user.id || canManage(req.user.id, channel), 403, 'La termina quien la abrió.')
    meetings.closePoll(poll, m)
    meetings.changed(channel.id)
    res.json({ ok: true })
  })

  const recent = new Map<string, number[]>()
  api.post('/voice/:id/reactions', json, (req, res) => {
    const { id } = enter(req.user.id, parse(input.byId, req.params).id), { emoji } = parse(input.cheer, req.body)
    need(inRoom(id, req.user.id), 409, 'Primero entra en la sala.')
    const now = Date.now(), last = (recent.get(req.user.id) ?? []).filter((at) => now - at < REACTIONS_MS)
    need(last.length < REACTIONS, 429, 'Espera un momento para volver a reaccionar.')
    recent.set(req.user.id, [...last, now])
    for (const ws of clients()) if (ws.voice === id) send(ws, { t: 'reaction', channelId: id, userId: req.user.id, emoji })
    res.status(201).json({ ok: true })
  })

  // ---- notes and cards belong to the room: whoever sees it writes in them, also from outside ----
  api.put('/voice/:id/notes', express.json({ limit: '200kb' }), (req, res) => {
    const { id } = room(req), { base, text } = parse(input.notesChange, req.body), now = meetings.notesOf(id)
    const merged = mergeText(base, now.text, text)
    need(merged.length <= input.MAX_NOTES, 413, `Las notas admiten hasta ${input.MAX_NOTES} caracteres.`)
    if (merged !== now.text) {
      run('INSERT INTO notes VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET text = excluded.text, version = excluded.version, updated = excluded.updated', id, merged, now.version + 1, Date.now())
      broadcast({ t: 'notes', channelId: id, notes: meetings.notesOf(id) }, id)
    }
    res.json(meetings.notesOf(id))
  })
  const dealt = (id: string) => { broadcast({ t: 'cards', channelId: id, cards: meetings.cardsOf(id) }, id) }
  const last = (id: string) => one<{ n: number }>('SELECT coalesce(max(position), 0) + 1 n FROM cards WHERE channel_id = ?', id)!.n
  api.post('/voice/:id/cards', json, (req, res) => {
    const { id } = room(req), { text, column } = parse(input.newCard, req.body)
    need(all('SELECT 1 FROM cards WHERE channel_id = ?', id).length < input.MAX_CARDS, 409, `El tablero admite hasta ${input.MAX_CARDS} tarjetas. Borra alguna.`)
    run('INSERT INTO cards VALUES (?,?,?,?,?,?)', randomUUID(), id, text, column, last(id), Date.now())
    dealt(id)
    res.status(201).json({ ok: true })
  })
  const card = (req: Request) => {
    const found = one<{ id: string; channel: string; text: string; column: string; position: number }>('SELECT id, channel_id channel, text, col "column", position FROM cards WHERE id = ?', parse(input.byId, req.params).id)
    need(found && ctx.channelFor(req.user.id, found.channel), 404, 'Esa tarjeta ya no existe.')
    return found
  }
  api.patch('/cards/:id', json, (req, res) => {
    const c = card(req), { text = c.text, column = c.column } = parse(input.cardChanges, req.body)
    run('UPDATE cards SET text = ?, col = ?, position = ?, updated = ? WHERE id = ?', text, column, column === c.column ? c.position : last(c.channel), Date.now(), c.id)
    dealt(c.channel)
    res.json({ ok: true })
  })
  api.delete('/cards/:id', (req, res) => {
    const c = card(req)
    run('DELETE FROM cards WHERE id = ?', c.id)
    dealt(c.channel)
    res.json({ ok: true })
  })
}
