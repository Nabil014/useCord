// What each person keeps about a channel: what they read and whether it is muted.
import type { Router } from 'express'
import * as input from '../../../shared/schema.ts'
import { parse, json } from '../../core/http.ts'
import type { Context } from '../../core/context.ts'

export function personalRoutes(api: Router, ctx: Context) {
  const { run, channelFor, visible, members, clients, send, broadcast } = ctx

  api.post('/channels/:id/read', json, (req, res) => {
    const channel = visible(req.user.id, parse(input.byId, req.params).id)
    const { id } = parse(input.read, req.body)
    run(`INSERT INTO reads VALUES (?,?,?) ON CONFLICT (user_id, channel_id) DO UPDATE SET last_id = max(last_id, excluded.last_id)`,
      req.user.id, channel.id, id)
    if (channel.mode === 'announce') broadcast({ t: 'seen', channelId: channel.id, userId: req.user.id, id }, channel.id)
    res.json({ ok: true })
  })
  api.put('/channels/:id/mute', json, (req, res) => {
    const channel = visible(req.user.id, parse(input.byId, req.params).id)
    const { muted } = parse(input.mute, req.body)
    run(muted ? 'INSERT OR IGNORE INTO muted_channels VALUES (?,?)' : 'DELETE FROM muted_channels WHERE user_id = ? AND channel_id = ?', req.user.id, channel.id)
    // To their other devices too.
    for (const ws of clients()) if (ws.userId === req.user.id) send(ws, { t: 'channel-muted', channelId: channel.id, muted })
    res.json({ ok: true })
  })
  /** Who can be mentioned here. */
  api.get('/channels/:id/people', (req, res) => {
    const channel = visible(req.user.id, parse(input.byId, req.params).id)
    res.json(members().filter((m) => channelFor(m.id, channel.id)).map((m) => m.id))
  })
}
