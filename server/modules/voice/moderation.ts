import { TrackSource } from 'livekit-server-sdk'
import type { Request, Router } from 'express'
import * as input from '../../../shared/schema.ts'
import { need, parse, json } from '../../core/http.ts'
import type { Context } from '../../core/context.ts'

/** What someone's app has to change rooms by itself. */
const moveMs = 3000

export function moderationRoutes(api: Router, ctx: Context) {
  const { rooms, visible, isAdmin, canManage, log, tell, callable, room, participants, guests } = ctx

  // ---- moderation. Private calls have no moderator. ----
  const moderated = async (req: Request) => {
    const { id, user } = parse(input.participant, req.params)
    const channel = room(req.user.id, id)
    need(!channel.direct, 404, 'Ese canal ya no existe.')
    need(canManage(req.user.id, channel) && (req.user.admin || !isAdmin(user)), 403, 'No puedes moderar a esa persona en esta sala.')
    const target = (await participants(id)).find((p) => p.identity === user)
    need(target, 404, 'Esa persona ya no está en la sala.')
    return { channel, target }
  }

  api.post('/voice/:id/participants/:user/mute', async (req, res) => {
    const { channel, target } = await moderated(req)
    for (const t of target.tracks) {
      if (t.source === TrackSource.MICROPHONE && !t.muted) await rooms.mutePublishedTrack(channel.id, target.identity, t.sid, true)
    }
    tell(target.identity, { t: 'muted', channelId: channel.id })
    log(req, 'Silenció a una persona', `${target.name} en ${channel.name}`)
    res.json({ ok: true })
  })
  api.delete('/voice/:id/participants/:user', async (req, res) => {
    const { channel, target } = await moderated(req)
    guests.get(channel.id)?.delete(target.identity)
    await rooms.removeParticipant(channel.id, target.identity)
    log(req, 'Sacó a una persona de una sala', `${target.name} de ${channel.name}`)
    res.json({ ok: true })
  })
  api.post('/voice/:id/participants/:user/move', json, async (req, res) => {
    const { channel, target } = await moderated(req)
    const to = callable(target.identity, parse(input.move, req.body).to)
    need(to && !to.direct && to.id !== channel.id, 400, 'Esa persona no puede entrar en esa sala.')
    need(req.user.admin || canManage(req.user.id, visible(req.user.id, to.id)), 403, 'Solo puedes mover entre salas de tu equipo.')
    tell(target.identity, { t: 'move', from: channel.id, channelId: to.id })
    log(req, 'Movió a una persona', `${target.name}: ${channel.name} → ${to.name}`)
    // Their app changes rooms by itself; if it doesn't, they are taken out of this one.
    setTimeout(() => { rooms.removeParticipant(channel.id, target.identity).catch(() => {}) }, moveMs).unref()
    res.json({ ok: true })
  })
}
