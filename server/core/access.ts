import type { Category, Channel } from '../../shared/schema.ts'
import { need } from './http.ts'
import type { Db } from './db.ts'

export function createAccess({ one, all }: Db) {
  // ---- who sees what. Every route and event about a channel goes through these. ----
  // A private conversation is for its people only: not even administrators get in.
  const SEES = `(EXISTS (SELECT 1 FROM users u WHERE u.id = ? AND u.disabled = 0 AND CASE WHEN c.direct = 1
    THEN EXISTS (SELECT 1 FROM channel_members cm WHERE cm.channel_id = c.id AND cm.user_id = u.id)
    ELSE u.admin = 1 OR c.private = 0 OR EXISTS
      (SELECT 1 FROM channel_roles cr JOIN user_roles ur ON ur.role_id = cr.role_id WHERE cr.channel_id = c.id AND ur.user_id = u.id)
    END))`
  const CHANNEL = `SELECT c.id, c.name, c.type, c.category_id categoryId, c.private, c.temporary,
    c.max_people maxPeople, c.max_screens maxScreens, c.direct, c.grouped, c.purpose, c.mode FROM channels c`
  const channelFor = (userId: string, id: string) => one<Channel>(`${CHANNEL} WHERE c.id = ? AND ${SEES}`, id, userId)
  /** Who was let in to a private room to talk, and when they were last there. It isn't written down: it ends when they leave. */
  const guests = new Map<string, Map<string, number>>()
  const letIn = (userId: string, id: string) => { guests.set(id, (guests.get(id) ?? new Map<string, number>()).set(userId, Date.now())) }
  const guestIn = (userId: string, id: string) => guests.get(id)?.has(userId)
    ? one<Channel>(`${CHANNEL} WHERE c.id = ? AND c.type = 'voice' AND EXISTS (SELECT 1 FROM users WHERE id = ? AND disabled = 0)`, id, userId) : undefined
  /** For the call itself: who is there, hearing and talking. Anything written goes through `channelFor`. */
  const hears = (userId: string, id: string) => channelFor(userId, id) ?? guestIn(userId, id)
  const isPrivateCall = (id: string) => !!one('SELECT 1 FROM channels WHERE id = ? AND direct = 1', id)
  function visible(userId: string, id: string, type?: Channel['type']) {
    const channel = channelFor(userId, id)
    need(channel && (!type || channel.type === type), 404, 'Ese canal ya no existe.') // Same answer as a missing one.
    return channel
  }
  // ---- who manages what. A team leader runs their team, and channels that belong to nobody else. ----
  const isAdmin = (userId: string) => !!one('SELECT 1 FROM users WHERE id = ? AND admin = 1 AND disabled = 0', userId)
  const teamsLedBy = (userId: string) => all<{ id: string }>(`SELECT ur.role_id id FROM user_roles ur
    JOIN positions p ON p.id = ur.position_id JOIN users u ON u.id = ur.user_id
    WHERE ur.user_id = ? AND p.manages = 1 AND u.disabled = 0`, userId).map((r) => r.id)
  const teamsOf = (channelId: string) => all<{ id: string }>('SELECT role_id id FROM channel_roles WHERE channel_id = ?', channelId).map((r) => r.id)
  /** Private, not a conversation, and every team in it is one this person leads. */
  const canManage = (userId: string, channel: Channel, led = teamsLedBy(userId)) => {
    if (channel.direct) return false
    if (isAdmin(userId)) return true
    const teams = teamsOf(channel.id)
    return !!channel.private && !!teams.length && teams.every((t) => led.includes(t))
  }
  const channelsFor = (userId: string) => {
    const list = all<Channel>(`${CHANNEL} WHERE ${SEES} ORDER BY c.position, c.created`, userId)
    const led = teamsLedBy(userId)
    for (const c of list) if (canManage(userId, c, led)) Object.assign(c, { manage: true, roles: teamsOf(c.id) })
    for (const c of list) if (c.direct) asSeen(c, userId)
    for (const id of guests.keys()) {
      const c = list.some((x) => x.id === id) ? undefined : guestIn(userId, id)
      if (c) list.push({ ...c, categoryId: null, purpose: '', guest: true })
    }
    return list
  }
  const peerOf = (channelId: string, userId: string) => one<{ peer: string; name: string }>(
    'SELECT u.id peer, u.name FROM channel_members m JOIN users u ON u.id = m.user_id WHERE m.channel_id = ? AND u.id != ?', channelId, userId)
  /** The people of a group who are still in the team, oldest first. */
  const groupPeople = (channelId: string) => all<{ id: string; name: string }>(`SELECT u.id, u.name FROM channel_members m
    JOIN users u ON u.id = m.user_id WHERE m.channel_id = ? AND u.disabled = 0 ORDER BY m.rowid`, channelId)
  /** A conversation as this person sees it: with the other one, or as a group. */
  function asSeen(channel: Channel & { grouped?: number }, userId: string): Channel {
    const { grouped } = channel
    delete channel.grouped
    if (!channel.direct) return channel
    if (!grouped) return Object.assign(channel, peerOf(channel.id, userId))
    const people = groupPeople(channel.id)
    const others = people.filter((p) => p.id !== userId)
    return Object.assign(channel, {
      name: channel.name || others.map((p) => p.name).join(', ') || 'Grupo',
      group: { title: channel.name, people: others.map((p) => p.id), owner: people[0]?.id ?? '', max: channel.maxPeople },
    })
  }
  /** Others only get the categories that hold something they can see: a name can give a secret away. */
  const layoutFor = (userId: string) => {
    const channels = channelsFor(userId)
    const categories = all<Category>('SELECT id, name FROM categories ORDER BY position')
      .filter((g) => isAdmin(userId) || channels.some((c) => c.categoryId === g.id))
    return { channels, categories }
  }

  return { SEES, guests, letIn, hears, isPrivateCall, channelFor, visible, isAdmin, teamsLedBy, teamsOf, canManage, channelsFor, groupPeople, asSeen, layoutFor }
}
export type Access = ReturnType<typeof createAccess>
