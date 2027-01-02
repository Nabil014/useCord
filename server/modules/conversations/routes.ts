// Private conversations, of two people or of a group.
import { randomUUID } from 'node:crypto'
import type { Router } from 'express'
import * as input from '../../../shared/schema.ts'
import type { Channel } from '../../../shared/schema.ts'
import { need, parse, json } from '../../core/http.ts'
import type { Context } from '../../core/context.ts'

export function conversationRoutes(api: Router, ctx: Context) {
  const { one, run, channelFor, visible, groupPeople, asSeen, sendLayout, accessChanged, deleteChannel } = ctx

  api.post('/direct/:id', (req, res) => {
    const { id } = parse(input.byId, req.params)
    need(id !== req.user.id && one('SELECT 1 FROM users WHERE id = ? AND disabled = 0', id), 404, 'Esa persona no está.')
    const pair = [req.user.id, id].sort().join(':') // One conversation per pair.
    let channel = one<{ id: string }>('SELECT id FROM channels WHERE direct = 1 AND grouped = 0 AND name = ?', pair)
    if (!channel) {
      channel = { id: randomUUID() }
      run("INSERT INTO channels (id, name, type, created, private, direct) VALUES (?,?,'text',?,1,1)", channel.id, pair, Date.now())
      for (const user of [req.user.id, id]) run('INSERT INTO channel_members VALUES (?,?)', channel.id, user)
      sendLayout()
    }
    res.json(asSeen(channelFor(req.user.id, channel.id)!, req.user.id))
  })

  // ---- private groups. Whoever is in one can name it, add people and leave; its owner sets the limit. ----
  const groupOf = (userId: string, id: string) => {
    const channel = visible(userId, id) as Channel & { grouped: number }
    need(channel.grouped, 404, 'Ese canal ya no existe.')
    return channel
  }
  const inTheTeam = (ids: string[]) => {
    for (const id of ids) need(one('SELECT 1 FROM users WHERE id = ? AND disabled = 0', id), 404, 'Esa persona no está.')
  }
  const fits = (people: number, max: number) => need(!max || people <= max, 400, `Este grupo admite hasta ${max} personas.`)
  /** Whoever joins finds what was said before already read. */
  const addToGroup = (channelId: string, userId: string) => {
    run('INSERT INTO channel_members VALUES (?,?)', channelId, userId)
    run(`INSERT OR REPLACE INTO reads SELECT ?, channel_id, max(id) FROM messages WHERE channel_id = ? GROUP BY channel_id`, userId, channelId)
  }
  api.post('/groups', json, (req, res) => {
    const { name, people, max } = parse(input.newGroup, req.body)
    const others = people.filter((id) => id !== req.user.id)
    need(others.length >= 2, 400, 'Un grupo necesita al menos otras dos personas.')
    inTheTeam(others)
    fits(others.length + 1, max)
    const id = randomUUID()
    run("INSERT INTO channels (id, name, type, created, private, direct, grouped, max_people) VALUES (?,?,'text',?,1,1,1,?)", id, name, Date.now(), max)
    for (const user of [req.user.id, ...others]) addToGroup(id, user)
    sendLayout()
    res.status(201).json(asSeen(channelFor(req.user.id, id)!, req.user.id))
  })
  api.patch('/groups/:id', json, (req, res) => {
    const channel = groupOf(req.user.id, parse(input.byId, req.params).id)
    const { name, max } = parse(input.groupChanges, req.body)
    if (max !== undefined && max !== channel.maxPeople) {
      const people = groupPeople(channel.id)
      need(people[0]?.id === req.user.id, 403, 'Solo quien creó el grupo puede cambiar el límite.')
      need(!max || max >= Math.max(3, people.length), 400, `El límite no puede ser menor que ${Math.max(3, people.length)}.`)
    }
    run('UPDATE channels SET name = ?, max_people = ? WHERE id = ?', name ?? channel.name, max ?? channel.maxPeople, channel.id)
    sendLayout()
    res.json(asSeen(channelFor(req.user.id, channel.id)!, req.user.id))
  })
  api.post('/groups/:id/people', json, async (req, res) => {
    const channel = groupOf(req.user.id, parse(input.byId, req.params).id)
    const inside = new Set(groupPeople(channel.id).map((p) => p.id))
    const added = parse(input.addPeople, req.body).people.filter((id) => !inside.has(id))
    inTheTeam(added)
    fits(inside.size + added.length, channel.maxPeople)
    for (const user of added) addToGroup(channel.id, user)
    await accessChanged()
    res.json(asSeen(channelFor(req.user.id, channel.id)!, req.user.id))
  })
  api.delete('/groups/:id/people/me', async (req, res) => {
    const { id } = groupOf(req.user.id, parse(input.byId, req.params).id)
    run('DELETE FROM channel_members WHERE channel_id = ? AND user_id = ?', id, req.user.id)
    if (groupPeople(id).length) await accessChanged()
    else await deleteChannel(id)
    res.json({ ok: true })
  })
}
