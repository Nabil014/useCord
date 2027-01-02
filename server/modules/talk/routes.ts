// Talking to someone: always with a reason, which stays as a request if it isn't answered. And the door of a private room.
import type { Router } from 'express'
import * as input from '../../../shared/schema.ts'
import type { Context } from '../../core/context.ts'
import { json, need, parse } from '../../core/http.ts'

/** How long a knock waits for someone to open. */
const KNOCK_MS = 60_000

export function talkRoutes(api: Router, ctx: Context) {
  const { one, run, clients, channelFor, hears, isPrivateCall, letIn, inRoom, room, send, sendLayout, sendPresence, tell, teamChanged, notifyPerson, requestFor, createRequest } = ctx
  /** Who waits at each door, and until when. */
  const knocks = new Map<string, number>()
  const roomOf = (userId: string) => [...clients()].find((ws) => ws.readyState === 1 && ws.userId === userId && ws.voice)?.voice ?? null
  const toRoom = (id: string, event: Parameters<typeof send>[1]) => { for (const ws of clients()) if (ws.voice === id && channelFor(ws.userId, id)) send(ws, event) }

  api.post('/talk', json, (req, res) => {
    const me = req.user.id, { how, to, request: about, kind, text } = parse(input.talk, req.body)
    need(to !== me, 400, 'Elige a otra persona.')
    need(one('SELECT 1 FROM users WHERE id = ? AND disabled = 0', to), 404, 'Esa persona ya no está.')
    const known = about ? requestFor(me, about) : undefined
    if (about) need(known && known.status !== 'done' && [known.from, known.to].includes(to), 404, 'Ese pedido ya no existe.')
    need(known || text, 400, 'Escribe el motivo.')

    // Everything that can fail goes before the request is written.
    const place = how === 'invite' ? roomOf(me) : how === 'knock' ? roomOf(to) : null
    if (how === 'invite') {
      const mine = place && channelFor(me, place) // Who was let in can't bring others.
      need(mine && !mine.direct, 409, 'Primero entra en una sala.')
    }
    const key = `${place}:${me}`
    if (how === 'knock') {
      need(place && !isPrivateCall(place), 409, 'Ya no está en una sala. Prueba a llamarle.')
      need((knocks.get(key) ?? 0) < Date.now(), 409, 'Ya has tocado la puerta. Espera un momento.')
      knocks.set(key, Date.now() + KNOCK_MS)
    }
    const id = known?.id ?? createRequest(me, { kind, to, text: text! })
    run('UPDATE requests SET called = ?, later = NULL WHERE id = ?', Date.now(), id)
    if (how === 'invite' && !hears(to, place!)) { letIn(to, place!); sendLayout(); sendPresence() }

    const request = requestFor(me, id)!, title = { call: 'te llama', invite: 'te invita a su sala', join: 'va a hablar contigo', knock: 'toca la puerta' }[how]
    tell(me, { t: 'request', request })
    tell(to, { t: 'request', request, how, ...(how === 'invite' && { channelId: place! }) })
    teamChanged()
    if (how === 'knock') toRoom(place!, { t: 'knock', channelId: place!, userId: me, name: req.user.name, text: request.text })
    notifyPerson(to, { title: `${req.user.name} ${title}`, body: request.text, tag: id, path: '/' }, request.kind === 'blocker' && request.from === me)
    res.status(201).json(request)
  })

  /** Whoever is inside opens, or not. Who comes in only hears and talks: the room's chat stays closed to them. */
  api.post('/voice/:id/door', json, (req, res) => {
    const channel = room(req.user.id, parse(input.byId, req.params).id)
    const { user, open } = parse(input.door, req.body), key = `${channel.id}:${user}`
    need(inRoom(channel.id, req.user.id), 403, 'Solo abre quien está en la sala.')
    need((knocks.get(key) ?? 0) >= Date.now(), 409, 'Ya no espera en la puerta.')
    knocks.delete(key)
    if (open) { letIn(user, channel.id); sendLayout(); sendPresence() }
    toRoom(channel.id, { t: 'knock-over', channelId: channel.id, userId: user })
    tell(user, { t: 'door', channelId: channel.id, open })
    res.json({ ok: true })
  })
}
