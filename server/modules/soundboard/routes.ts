import { randomUUID } from 'node:crypto'
import express, { type Router } from 'express'
import * as input from '../../../shared/schema.ts'
import type { BoardSound } from '../../../shared/schema.ts'
import { need, parse } from '../../core/http.ts'
import { isAudio } from '../../core/file-types.ts'
import type { Context } from '../../core/context.ts'

const MAX_SOUNDS = 48

export function soundboardRoutes(api: Router, ctx: Context) {
  const { one, all, run, nameOf, log, clients, send, broadcast, enter } = ctx
  const { soundGapMs = 1000 } = ctx.options

  // ---- soundboard. Every app in the room plays the sound by itself; nothing goes through LiveKit. ----
  const sounds = () => all<BoardSound>('SELECT id, name, emoji, user_id userId FROM sounds ORDER BY created')
  const soundsChanged = () => broadcast({ t: 'sounds', sounds: sounds() })
  api.get('/sounds', (_req, res) => { res.json(sounds()) })
  api.post('/sounds', express.raw({ type: () => true, limit: '1mb' }), (req, res) => {
    const { name, emoji } = parse(input.newSound, req.query)
    need(Buffer.isBuffer(req.body) && isAudio(req.body), 400, 'El sonido tiene que ser MP3, WAV u OGG.')
    need(req.body.length <= input.MAX_SOUND_KB * 1024, 413, `El audio supera el límite de ${input.MAX_SOUND_KB} KB.`)
    need(sounds().length < MAX_SOUNDS, 409, `Ya hay ${MAX_SOUNDS} sonidos, el máximo. Borra alguno antes.`)
    const id = randomUUID()
    run('INSERT INTO sounds VALUES (?,?,?,?,?,?)', id, name, emoji, req.user.id, req.body, Date.now())
    soundsChanged()
    res.status(201).json({ id })
  })
  api.get('/sounds/:id', (req, res) => {
    const found = one<{ data: Uint8Array }>('SELECT data FROM sounds WHERE id = ?', parse(input.byId, req.params).id)
    need(found, 404, 'Ese sonido ya no existe.')
    res.set('Cache-Control', 'private, max-age=86400').type('application/octet-stream').send(Buffer.from(found.data))
  })
  api.delete('/sounds/:id', (req, res) => {
    const { id } = parse(input.byId, req.params)
    const sound = one<{ name: string; user_id: string }>('SELECT name, user_id FROM sounds WHERE id = ?', id)
    need(sound, 404, 'Ese sonido ya no existe.')
    need(req.user.admin || sound.user_id === req.user.id, 403, 'Solo puedes borrar tus sonidos.')
    run('DELETE FROM sounds WHERE id = ?', id)
    if (sound.user_id !== req.user.id) log(req, 'Borró un sonido de otra persona', `${sound.name} de ${nameOf('users', sound.user_id)}`)
    soundsChanged()
    res.json({ ok: true })
  })
  const lastSound = new Map<string, number>()
  api.post('/voice/:id/sounds/:sound', (req, res) => {
    const { id, sound } = parse(input.playSound, req.params)
    const channel = enter(req.user.id, id)
    const inside = [...clients()].filter((ws) => ws.readyState === 1 && ws.voice === channel.id)
    need(inside.some((ws) => ws.userId === req.user.id && !ws.deaf), 403, 'Para usar el panel, entra en la sala con el sonido activado.')
    const found = sound in input.BOARD ? input.BOARD[sound as input.BoardId] : one<{ emoji: string }>('SELECT emoji FROM sounds WHERE id = ?', sound)
    need(found, 404, 'Ese sonido ya no existe.')
    need(Date.now() - (lastSound.get(req.user.id) ?? 0) >= soundGapMs, 429, 'Espera un segundo entre un sonido y otro.')
    lastSound.set(req.user.id, Date.now())
    for (const ws of inside) send(ws, { t: 'sound', channelId: channel.id, userId: req.user.id, id: sound, emoji: found.emoji })
    res.json({ ok: true })
  })
}
