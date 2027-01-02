import { AccessToken, TrackSource } from 'livekit-server-sdk'
import type { Router } from 'express'
import * as input from '../../../shared/schema.ts'
import { need, parse, json } from '../../core/http.ts'
import type { Context } from '../../core/context.ts'

const BASE_SOURCES = [TrackSource.CAMERA, TrackSource.MICROPHONE]
const SCREEN_SOURCES = [TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO]
const permission = (sources: TrackSource[]) => ({ canSubscribe: true, canPublish: true, canPublishData: false, canPublishSources: sources })

export function voiceRoutes(api: Router, ctx: Context) {
  const { livekit, rooms, topics, inRoom, sendPresence, room, enter, participants } = ctx

  api.put('/voice/:id/status', json, (req, res) => {
    const channel = room(req.user.id, parse(input.byId, req.params).id)
    need(!channel.direct, 404, 'Ese canal ya no existe.')
    need(inRoom(channel.id, req.user.id), 403, 'Solo quien está en la sala puede cambiar su estado.')
    const { status } = parse(input.roomStatus, req.body)
    if (status) topics.set(channel.id, status)
    else topics.delete(channel.id)
    sendPresence()
    res.json({ ok: true })
  })

  // Screen slots are handed out one at a time, so two people can't take the last one together.
  let queue: Promise<unknown> = Promise.resolve()
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work)
    queue = next.catch(() => {})
    return next
  }

  api.post('/voice/:id/token', async (req, res) => {
    const channel = enter(req.user.id, parse(input.byId, req.params).id)
    const inside = await participants(channel.id)
    need(inside.length < channel.maxPeople || inside.some((p) => p.identity === req.user.id), 409, 'La sala está llena.')
    const token = new AccessToken(livekit.key, livekit.secret, { identity: req.user.id, name: req.user.name, ttl: '1m' })
    // No screen yet: POST /voice/:id/screen grants it while there is a free slot.
    token.addGrant({ roomJoin: true, room: channel.id, ...permission(BASE_SOURCES) })
    res.json({ url: livekit.url, token: await token.toJwt() })
  })
  api.post('/voice/:id/screen', async (req, res) => {
    const channel = enter(req.user.id, parse(input.byId, req.params).id)
    await inTurn(async () => {
      const inside = await participants(channel.id)
      need(inside.some((p) => p.identity === req.user.id), 409, 'Primero entra en la sala.')
      const sharing = inside.filter((p) => p.identity !== req.user.id && p.permission?.canPublishSources.includes(TrackSource.SCREEN_SHARE))
      need(sharing.length < channel.maxScreens, 409,
        channel.maxScreens ? `Ya hay ${sharing.length} pantallas compartidas, el máximo de esta sala.` : 'En esta sala no se comparte pantalla.')
      await rooms.updateParticipant(channel.id, req.user.id, { permission: permission([...BASE_SOURCES, ...SCREEN_SOURCES]) })
    })
    res.json({ ok: true })
  })
  api.delete('/voice/:id/screen', async (req, res) => {
    const channel = enter(req.user.id, parse(input.byId, req.params).id)
    await rooms.updateParticipant(channel.id, req.user.id, { permission: permission(BASE_SOURCES) }).catch(() => {}) // Already gone.
    res.json({ ok: true })
  })
}
