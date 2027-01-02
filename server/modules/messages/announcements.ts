// Announcements, which everyone is told about and confirms, and calling everyone in a channel.
import { randomUUID } from 'node:crypto'
import type { Router } from 'express'
import * as input from '../../../shared/schema.ts'
import type { Channel } from '../../../shared/schema.ts'
import type { Context } from '../../core/context.ts'
import { json, need, parse } from '../../core/http.ts'
import { nextPosition } from '../channels/positions.ts'

export function announcementRoutes(api: Router, ctx: Context) {
  const {
    db, one, all, run, together, channelFor, visible, canManage, members, log, clients, send, broadcast, sendLayout,
    messageById, announce, notifyPerson, emptySince, inRoom,
  } = ctx

  /** How far each person has read, to say who has seen each announcement. */
  api.get('/channels/:id/readers', (req, res) => {
    const channel = visible(req.user.id, parse(input.byId, req.params).id)
    need(channel.mode === 'announce', 400, 'Ese canal no es de comunicados.')
    const read = new Map(all<{ user: string; last: number }>('SELECT user_id user, last_id last FROM reads WHERE channel_id = ?', channel.id).map((r) => [r.user, r.last]))
    res.json(Object.fromEntries(members().filter((m) => channelFor(m.id, channel.id)).map((m) => [m.id, read.get(m.id) ?? 0])))
  })

  api.put('/messages/:id/ack', (req, res) => {
    const { id } = parse(input.byMessage, req.params)
    const m = one<{ channel_id: string; user_id: string }>('SELECT channel_id, user_id FROM messages WHERE id = ?', id)
    const channel = m && channelFor(req.user.id, m.channel_id)
    need(m && channel, 404, 'Ese mensaje ya no existe.')
    need(channel.mode === 'announce' && m.user_id !== req.user.id, 400, 'Ese mensaje no se confirma.')
    run('INSERT OR IGNORE INTO acks VALUES (?,?,?)', id, req.user.id, Date.now())
    const message = messageById(id)
    broadcast({ t: 'message-updated', message }, m.channel_id)
    res.json(message)
  })

  /** Rings everyone who sees the channel. From a text one it opens a room with the same people; it goes when it empties. */
  api.post('/channels/:id/call', json, (req, res) => {
    const channel = visible(req.user.id, parse(input.byId, req.params).id)
    const { reason, urgent } = parse(input.callAll, req.body)
    need(canManage(req.user.id, channel), 403, 'Solo quien administra el canal puede llamar a todos.')
    let roomId = channel.id
    if (channel.type === 'text') {
      need(!one('SELECT 1 FROM messages m JOIN channels c ON c.id = m.call_id WHERE m.channel_id = ?', channel.id), 409, 'Ya hay una llamada en marcha en este canal.')
      roomId = randomUUID()
    }
    const added = together(() => {
      if (roomId !== channel.id) {
        run('INSERT INTO channels (id, name, type, created, position, category_id, private, temporary) VALUES (?,?,\'voice\',?,?,?,?,1)',
          roomId, `Llamada de ${channel.name}`.slice(0, 40), Date.now(), nextPosition(db, 'channels'), channel.categoryId, channel.private)
        run('INSERT INTO channel_roles SELECT ?, role_id FROM channel_roles WHERE channel_id = ?', roomId, channel.id)
      }
      return run('INSERT INTO messages (channel_id, user_id, text, created, call_id) VALUES (?,?,?,?,?)', channel.id, req.user.id, reason, Date.now(), roomId)
    })
    if (roomId !== channel.id) { emptySince.set(roomId, Date.now()); sendLayout() }
    log(req, urgent ? 'Llamó a todos con urgencia' : 'Llamó a todos', channel.name)
    const message = announce(added.lastInsertRowid)
    const called = members().filter((m) => m.id !== req.user.id && channelFor(m.id, channel.id))
    for (const ws of clients()) {
      if (called.some((m) => m.id === ws.userId) && !inRoom(roomId, ws.userId)) send(ws, { t: 'call-all', message, channel: channel.name, urgent })
    }
    for (const m of called) notifyPerson(m.id, { title: `${req.user.name} llama a todos en ${channel.name}`, body: reason, tag: roomId, channel: channel.id }, urgent)
    res.status(201).json({ room: channelFor(req.user.id, roomId)! } satisfies { room: Channel })
  })
}
