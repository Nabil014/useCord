import { randomUUID } from 'node:crypto'
import type { Router } from 'express'
import * as input from '../../../shared/schema.ts'
import { need, parse, json, admin } from '../../core/http.ts'
import type { Context } from '../../core/context.ts'
import { nextPosition } from './positions.ts'

const MAX_TEMPORARY = 20

export function channelRoutes(api: Router, ctx: Context) {
  const { db, one, run, channelFor, visible, teamsLedBy, canManage, nameOf, log, sendLayout, accessChanged, emptySince, deleteChannel } = ctx

  const setChannelRoles = (channelId: string, ids: string[]) => {
    for (const role of ids) need(one('SELECT 1 FROM roles WHERE id = ?', role), 400, 'Ese equipo ya no existe.')
    run('DELETE FROM channel_roles WHERE channel_id = ?', channelId)
    for (const role of new Set(ids)) run('INSERT INTO channel_roles VALUES (?,?)', channelId, role)
  }

  api.post('/channels', json, (req, res) => {
    const data = parse(input.newChannel, req.body)
    if (data.temporary) { // A public voice room that goes away when it empties.
      need(req.user.admin, 403, 'Solo un administrador puede abrir salas temporales.')
      need(data.type === 'voice' && !data.private, 400, 'Las salas temporales son de voz y públicas.')
      need(one<{ n: number }>('SELECT count(*) n FROM channels WHERE temporary = 1')!.n < MAX_TEMPORARY, 409, 'Ya hay demasiadas salas temporales.')
    } else if (!req.user.admin) {
      const led = teamsLedBy(req.user.id)
      need(data.private && data.roles.length && data.roles.every((t) => led.includes(t)), 403, 'Solo puedes crear canales privados de tu equipo.')
    }
    if (data.categoryId) need(one('SELECT 1 FROM categories WHERE id = ?', data.categoryId), 400, 'Esa categoría ya no existe.')
    for (const role of data.roles) need(one('SELECT 1 FROM roles WHERE id = ?', role), 400, 'Ese equipo ya no existe.')
    need(data.type === 'text' || data.mode === 'open', 400, 'Solo un canal de texto puede limitar quién escribe.')
    const id = randomUUID()
    run('INSERT INTO channels (id, name, type, created, position, category_id, private, temporary, purpose, mode) VALUES (?,?,?,?,?,?,?,?,?,?)',
      id, data.name, data.type, Date.now(), nextPosition(db, 'channels'), data.categoryId, Number(data.private), Number(data.temporary), data.purpose, data.mode)
    if (data.private) setChannelRoles(id, data.roles)
    if (data.temporary) emptySince.set(id, Date.now())
    else log(req, data.private ? 'Creó un canal privado' : 'Creó un canal', data.name)
    sendLayout()
    res.status(201).json(channelFor(req.user.id, id))
  })
  api.patch('/channels/:id', json, async (req, res) => {
    const { id } = parse(input.byId, req.params)
    const changes = parse(input.channelChanges, req.body)
    const channel = visible(req.user.id, id)
    need(!channel.direct, 404, 'Ese canal ya no existe.')
    need(canManage(req.user.id, channel), 403, 'No puedes editar ese canal.')
    if (!req.user.admin) { // It stays private and only for teams they lead: nothing to open up or hand over.
      const led = teamsLedBy(req.user.id)
      need(changes.private !== false && (!changes.roles || (changes.roles.length && changes.roles.every((t) => led.includes(t)))),
        403, 'El canal tiene que seguir siendo privado y de tu equipo.')
    }
    need(channel.type === 'text' || (changes.mode ?? 'open') === 'open', 400, 'Solo un canal de texto puede limitar quién escribe.')
    if (changes.roles) setChannelRoles(id, changes.roles)
    run('UPDATE channels SET name = ?, private = ?, max_people = ?, max_screens = ?, purpose = ?, mode = ? WHERE id = ?',
      changes.name ?? channel.name, Number(changes.private ?? channel.private),
      changes.maxPeople ?? channel.maxPeople, changes.maxScreens ?? channel.maxScreens, changes.purpose ?? channel.purpose, changes.mode ?? channel.mode, id)
    log(req, 'Editó un canal', changes.name && changes.name !== channel.name ? `${channel.name} → ${changes.name}` : channel.name)
    await accessChanged()
    res.json(channelFor(req.user.id, id))
  })
  api.delete('/channels/:id', admin, async (req, res) => {
    const { id } = parse(input.byId, req.params)
    need(!one('SELECT 1 FROM channels WHERE id = ? AND direct = 1', id), 404, 'Ese canal ya no existe.')
    const name = nameOf('channels', id)
    await deleteChannel(id)
    if (name) log(req, 'Borró un canal', name)
    res.json({ ok: true })
  })
}
