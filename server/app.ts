import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { createWriteStream, existsSync, mkdirSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { createServer, type IncomingMessage } from 'node:http'
import { join, resolve } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import express, { type ErrorRequestHandler, type Request, type RequestHandler, type Response } from 'express'
import { AccessToken, RoomServiceClient, TrackSource } from 'livekit-server-sdk'
import { WebSocket, WebSocketServer } from 'ws'
import { z } from 'zod'
import * as input from '../shared/schema.ts'
import type { Category, Channel, Member, Message, Presence, Role, ServerEvent, Unread, User } from '../shared/schema.ts'
import { openDb } from './db.ts'

const derive = promisify(scrypt)
const DAY = 86_400_000
const SESSION_MS = 30 * DAY
const INLINE = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'video/mp4', 'video/webm'])
const sha = (s: string) => createHash('sha256').update(s).digest('hex')

declare global {
  namespace Express { interface Request { user: SessionUser } }
}
type SessionUser = User & { session: string }
type Client = WebSocket & { userId: string; session: string; voice: string | null; alive: boolean }

export interface Options {
  dataDir: string
  livekit: { url: string; internalUrl: string; key: string; secret: string }
  maxUpload?: number
  secureCookie?: boolean
  trustProxy?: boolean
  /** How often rooms are checked, and how long a temporary one may stay empty. */
  sweepMs?: number
  temporaryGraceMs?: number
}
const MAX_TEMPORARY = 20
const BASE_SOURCES = [TrackSource.CAMERA, TrackSource.MICROPHONE]
const SCREEN_SOURCES = [TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO]
const permission = (sources: TrackSource[]) => ({ canSubscribe: true, canPublish: true, canPublishData: false, canPublishSources: sources })

class HttpError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}
function need(ok: unknown, status: number, message: string): asserts ok {
  if (!ok) throw new HttpError(status, message)
}
function parse<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const result = schema.safeParse(data)
  if (result.success) return result.data
  const issue = result.error.issues[0]!
  throw new HttpError(400, issue.message.startsWith('Invalid') ? 'Datos no válidos.' : issue.message)
}

async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  return `${salt}:${((await derive(password, salt, 64)) as Buffer).toString('hex')}`
}
async function checkPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':') as [string, string]
  return timingSafeEqual(Buffer.from(hash, 'hex'), (await derive(password, salt, 64)) as Buffer)
}

export async function createApp(options: Options) {
  const { dataDir, livekit, maxUpload = 200 * 1024 * 1024, secureCookie = false, trustProxy = false,
    sweepMs = 10_000, temporaryGraceMs = 60_000 } = options
  const moveMs = 3000
  const filesDir = resolve(dataDir, 'files')
  mkdirSync(filesDir, { recursive: true })
  const db = openDb(join(dataDir, 'usecord.db'))
  const rooms = new RoomServiceClient(livekit.internalUrl, livekit.key, livekit.secret)
  const dummyHash = await hashPassword(randomUUID())

  const { one, all, run } = db

  if (!one('SELECT 1 FROM channels')) {
    const seed = 'INSERT INTO channels (id, name, type, created, position) VALUES (?,?,?,?,?)'
    run(seed, randomUUID(), 'general', 'text', Date.now(), 0)
    run(seed, randomUUID(), 'Sala principal', 'voice', Date.now(), 1)
  }
  // The first account needs an invite too, so a fresh public server can't be claimed by a stranger.
  let firstInvite: string | null = null
  if (!one('SELECT 1 FROM users')) {
    run('DELETE FROM invites WHERE admin = 1')
    firstInvite = randomBytes(9).toString('base64url')
    run('INSERT INTO invites VALUES (?,1,?,1)', firstInvite, Date.now() + 7 * DAY)
  }

  // ---- who sees what. Every route and event about a channel goes through these. ----
  // A private conversation is for its two people only: not even administrators get in.
  const SEES = `(EXISTS (SELECT 1 FROM users u WHERE u.id = ? AND u.disabled = 0 AND CASE WHEN c.direct = 1
    THEN EXISTS (SELECT 1 FROM channel_members cm WHERE cm.channel_id = c.id AND cm.user_id = u.id)
    ELSE u.admin = 1 OR c.private = 0 OR EXISTS
      (SELECT 1 FROM channel_roles cr JOIN user_roles ur ON ur.role_id = cr.role_id WHERE cr.channel_id = c.id AND ur.user_id = u.id)
    END))`
  const CHANNEL = `SELECT c.id, c.name, c.type, c.category_id categoryId, c.private, c.temporary,
    c.max_people maxPeople, c.max_screens maxScreens, c.direct FROM channels c`
  const channelFor = (userId: string, id: string) => one<Channel>(`${CHANNEL} WHERE c.id = ? AND ${SEES}`, id, userId)
  function visible(userId: string, id: string, type?: Channel['type']) {
    const channel = channelFor(userId, id)
    need(channel && (!type || channel.type === type), 404, 'Ese canal ya no existe.') // Same answer as a missing one.
    return channel
  }
  const channelsFor = (userId: string) => {
    const list = all<Channel>(`${CHANNEL} WHERE ${SEES} ORDER BY c.position, c.created`, userId)
    if (one('SELECT 1 FROM users WHERE id = ? AND admin = 1', userId)) {
      const links = all<{ channel: string; role: string }>('SELECT channel_id channel, role_id role FROM channel_roles')
      for (const c of list) if (!c.direct) c.roles = links.filter((l) => l.channel === c.id).map((l) => l.role)
    }
    for (const c of list) if (c.direct) Object.assign(c, peerOf(c.id, userId))
    return list
  }
  const peerOf = (channelId: string, userId: string) => one<{ peer: string; name: string }>(
    'SELECT u.id peer, u.name FROM channel_members m JOIN users u ON u.id = m.user_id WHERE m.channel_id = ? AND u.id != ?', channelId, userId)
  /** Others only get the categories that hold something they can see: a name can give a secret away. */
  const layoutFor = (userId: string) => {
    const channels = channelsFor(userId)
    const isAdmin = !!one('SELECT 1 FROM users WHERE id = ? AND admin = 1', userId)
    const categories = all<Category>('SELECT id, name FROM categories ORDER BY position')
      .filter((g) => isAdmin || channels.some((c) => c.categoryId === g.id))
    return { channels, categories }
  }
  const roles = () => all<Role>('SELECT id, name FROM roles ORDER BY name')
  const members = (): Member[] => {
    const links = all<{ user: string; role: string }>('SELECT user_id user, role_id role FROM user_roles')
    return all<User>('SELECT id, name, admin FROM users WHERE disabled = 0 ORDER BY name')
      .map((m) => ({ ...m, roles: links.filter((l) => l.user === m.id).map((l) => l.role) }))
  }
  const MESSAGE = `SELECT m.id, m.channel_id channelId, m.user_id userId, u.name author, m.text, m.created, m.edited,
    f.id fileId, f.name fileName, f.mime fileMime, f.size fileSize,
    m.reply_to replyTo, ru.name replyAuthor, substr(coalesce(nullif(r.text, ''), rf.name), 1, 140) replyText
    FROM messages m JOIN users u ON u.id = m.user_id LEFT JOIN files f ON f.id = m.file_id
    LEFT JOIN messages r ON r.id = m.reply_to LEFT JOIN users ru ON ru.id = r.user_id LEFT JOIN files rf ON rf.id = r.file_id`
  /** Adds reactions and mentions to rows read with MESSAGE. */
  const complete = (rows: Message[]) => {
    const ids = JSON.stringify(rows.map((m) => m.id))
    const among = 'message_id IN (SELECT value FROM json_each(?))'
    const reactions = all<{ message: number; user: string; emoji: string }>(
      `SELECT message_id message, user_id user, emoji FROM reactions WHERE ${among} ORDER BY rowid`, ids)
    const mentions = all<{ message: number; user: string }>(`SELECT message_id message, user_id user FROM mentions WHERE ${among}`, ids)
    for (const m of rows) {
      const mine = reactions.filter((r) => r.message === m.id)
      m.reactions = [...new Set(mine.map((r) => r.emoji))].map((emoji) => ({ emoji, users: mine.filter((r) => r.emoji === emoji).map((r) => r.user) }))
      m.mentions = mentions.filter((x) => x.message === m.id).map((x) => x.user)
    }
    return rows
  }
  const messageById = (id: number | bigint) => complete(all<Message>(`${MESSAGE} WHERE m.id = ?`, id))[0]!

  /** "@name" and "@todos", only for people who can see the channel: a mention must not reveal it. */
  const saveMentions = (messageId: number | bigint, channelId: string, author: string, text: string) => {
    run('DELETE FROM mentions WHERE message_id = ?', messageId)
    if (!text.includes('@')) return
    const found = (name: string) => new RegExp(`(?<![\\p{L}\\p{N}_])@${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`, 'iu')
    const everyone = found('todos').test(text)
    // Longest names first, so "@Ana María" isn't also a mention of "Ana".
    let rest = text
    for (const m of members().sort((a, b) => b.name.length - a.name.length)) {
      const named = found(m.name).test(rest)
      if (named) rest = rest.replace(new RegExp(found(m.name), 'giu'), ' ')
      if ((named || everyone) && m.id !== author && channelFor(m.id, channelId)) run('INSERT INTO mentions VALUES (?,?)', messageId, m.id)
    }
  }
  const unreadFor = (userId: string) => {
    const rows = all<{ channel: string } & Unread>(`SELECT m.channel_id channel, count(*) count,
        count((SELECT 1 FROM mentions x WHERE x.message_id = m.id AND x.user_id = me.id)) mentions
      FROM users me JOIN messages m ON m.user_id != me.id AND m.created >= me.created
      JOIN channels c ON c.id = m.channel_id
      WHERE me.id = ? AND ${SEES} AND m.id > coalesce((SELECT last_id FROM reads r WHERE r.user_id = me.id AND r.channel_id = c.id), 0)
      GROUP BY m.channel_id`, userId, userId)
    return Object.fromEntries(rows.map(({ channel, count, mentions }) => [channel, { count, mentions }]))
  }

  // ---- realtime ----
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 })
  const clients = () => wss.clients as Set<Client>
  const send = (ws: Client, event: ServerEvent) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(event)) }
  const broadcast = (event: ServerEvent, channelId?: string) => {
    for (const ws of clients()) if (!channelId || channelFor(ws.userId, channelId)) send(ws, event)
  }
  const presenceFor = (userId: string): Presence => {
    const online = new Set<string>(), voice: Record<string, string> = {}
    for (const ws of clients()) {
      if (ws.readyState !== 1) continue
      online.add(ws.userId)
      if (ws.voice && channelFor(userId, ws.voice)) voice[ws.userId] = ws.voice
    }
    return { t: 'presence', online: [...online], voice }
  }
  const sendPresence = () => { for (const ws of clients()) send(ws, presenceFor(ws.userId)) }
  const sendLayout = () => { for (const ws of clients()) send(ws, { t: 'channels', ...layoutFor(ws.userId) }) }

  // ---- calls ----
  /** A voice channel, or a private conversation, that this person can see. */
  const callable = (userId: string, id: string) => {
    const channel = channelFor(userId, id)
    return channel && (channel.type === 'voice' || channel.direct) ? channel : undefined
  }
  const room = (userId: string, id: string) => {
    const channel = callable(userId, id)
    need(channel, 404, 'Ese canal ya no existe.')
    return channel
  }
  const participants = (room: string) => rooms.listParticipants(room).catch(() => []) // Nobody has opened it.
  /** Takes out of the rooms whoever lost access. A token already handed out could let them back in, so this repeats. */
  const enforceRooms = async () => {
    for (const room of await rooms.listRooms().catch(() => [])) {
      for (const p of await participants(room.name)) {
        if (!one('SELECT 1 FROM users WHERE id = ?', p.identity)) continue // Not one of ours: load tests.
        if (!channelFor(p.identity, room.name)) await rooms.removeParticipant(room.name, p.identity).catch(() => {})
      }
    }
  }
  const accessChanged = async () => {
    for (const ws of clients()) if (ws.voice && !channelFor(ws.userId, ws.voice)) ws.voice = null
    sendLayout()
    sendPresence()
    await enforceRooms()
  }
  // Screen slots are handed out one at a time, so two people can't take the last one together.
  let queue: Promise<unknown> = Promise.resolve()
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work)
    queue = next.catch(() => {})
    return next
  }

  // ---- sessions ----
  const userFrom = (req: IncomingMessage): SessionUser | null => {
    const token = /(?:^|;\s*)sid=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1]
    if (!token) return null
    const user = one<User>(`SELECT u.id, u.name, u.admin FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.hash = ? AND s.expires > ? AND u.disabled = 0`, sha(token), Date.now())
    return user ? { ...user, session: sha(token) } : null
  }
  const cookie = { httpOnly: true, sameSite: 'lax' as const, secure: secureCookie, path: '/' }
  const startSession = (res: Response, userId: string) => {
    const token = randomBytes(32).toString('base64url')
    run('DELETE FROM sessions WHERE expires < ?', Date.now())
    run('INSERT INTO sessions VALUES (?,?,?)', sha(token), userId, Date.now() + SESSION_MS)
    res.cookie('sid', token, { ...cookie, maxAge: SESSION_MS })
  }

  const attempts = new Map<string, number[]>()
  const limit: RequestHandler = (req, _res, next) => {
    const now = Date.now()
    if (attempts.size > 10_000) attempts.clear()
    const recent = (attempts.get(req.ip ?? '') ?? []).filter((t) => t > now - 600_000)
    need(recent.length < 20, 429, 'Demasiados intentos. Espera unos minutos.')
    attempts.set(req.ip ?? '', [...recent, now])
    next()
  }

  const app = express()
  app.disable('x-powered-by')
  if (trustProxy) app.set('trust proxy', 1)
  app.use((_req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' })
    next()
  })
  const api = express.Router()
  app.use('/api', api)
  const json = express.json({ limit: '64kb' })

  api.post('/register', limit, json, async (req, res) => {
    const { name, password, invite: code } = parse(input.registration, req.body)
    const hash = await hashPassword(password)
    const invite = one<{ admin: number }>('SELECT admin FROM invites WHERE code = ? AND uses_left > 0 AND expires > ?', code, Date.now())
    need(invite, 403, 'La invitación no es válida o ha caducado.')
    need(!one('SELECT 1 FROM users WHERE name = ?', name), 409, 'Ese nombre ya está en uso.')
    const id = randomUUID()
    run('INSERT INTO users VALUES (?,?,?,?,0,?)', id, name, hash, invite.admin, Date.now())
    run('UPDATE invites SET uses_left = uses_left - 1 WHERE code = ?', code)
    startSession(res, id)
    broadcast({ t: 'members', members: members() })
    res.status(201).json({ ok: true })
  })

  api.post('/login', limit, json, async (req, res) => {
    const { name, password } = parse(input.login, req.body)
    const user = one<{ id: string; password: string }>('SELECT id, password FROM users WHERE name = ? AND disabled = 0', name)
    const ok = await checkPassword(password, user?.password ?? dummyHash)
    need(user && ok, 401, 'Nombre o contraseña incorrectos.')
    startSession(res, user.id)
    res.json({ ok: true })
  })

  // Everything below needs an account.
  api.use((req, _res, next) => {
    const user = userFrom(req)
    need(user, 401, 'Inicia sesión.')
    req.user = user
    next()
  })
  const admin: RequestHandler = (req, _res, next) => { need(req.user.admin, 403, 'Solo para administradores.'); next() }

  api.post('/logout', (req, res) => {
    run('DELETE FROM sessions WHERE hash = ?', req.user.session)
    for (const ws of clients()) if (ws.session === req.user.session) ws.close(4001)
    res.clearCookie('sid', cookie).json({ ok: true })
  })
  api.get('/me', (req, res) => {
    const { id, name, admin } = req.user
    res.json({ user: { id, name, admin }, ...layoutFor(id), roles: roles(), members: members(), unread: unreadFor(id), maxUpload })
  })

  api.post('/invites', admin, json, (req, res) => {
    const { uses } = parse(input.newInvite, req.body)
    const code = randomBytes(9).toString('base64url')
    run('INSERT INTO invites VALUES (?,?,?,0)', code, uses, Date.now() + 7 * DAY)
    res.status(201).json({ code, uses })
  })

  const removeFile = async (id: string | null) => {
    if (!id) return
    run('DELETE FROM files WHERE id = ?', id)
    await rm(join(filesDir, id), { force: true })
  }

  const emptySince = new Map<string, number>()
  const deleteChannel = async (id: string) => {
    const files = all<{ id: string }>('SELECT file_id id FROM messages WHERE channel_id = ? AND file_id IS NOT NULL', id)
    run('DELETE FROM channels WHERE id = ?', id)
    emptySince.delete(id)
    sendLayout()
    for (const f of files) await removeFile(f.id)
    await rooms.deleteRoom(id).catch(() => {}) // Nobody was in it.
  }
  const setChannelRoles = (channelId: string, ids: string[]) => {
    for (const role of ids) need(one('SELECT 1 FROM roles WHERE id = ?', role), 400, 'Ese equipo ya no existe.')
    run('DELETE FROM channel_roles WHERE channel_id = ?', channelId)
    for (const role of new Set(ids)) run('INSERT INTO channel_roles VALUES (?,?)', channelId, role)
  }
  const nextPosition = (table: 'channels' | 'categories') => one<{ n: number }>(`SELECT coalesce(max(position), -1) + 1 n FROM ${table}`)!.n

  api.post('/channels', json, (req, res) => {
    const data = parse(input.newChannel, req.body)
    if (data.temporary) { // Anyone can open one: a public voice room that goes away when it empties.
      need(data.type === 'voice' && !data.private, 400, 'Las salas temporales son de voz y públicas.')
      need(one<{ n: number }>('SELECT count(*) n FROM channels WHERE temporary = 1')!.n < MAX_TEMPORARY, 409, 'Ya hay demasiadas salas temporales.')
    } else need(req.user.admin, 403, 'Solo para administradores.')
    if (data.categoryId) need(one('SELECT 1 FROM categories WHERE id = ?', data.categoryId), 400, 'Esa categoría ya no existe.')
    for (const role of data.roles) need(one('SELECT 1 FROM roles WHERE id = ?', role), 400, 'Ese equipo ya no existe.')
    const id = randomUUID()
    run('INSERT INTO channels (id, name, type, created, position, category_id, private, temporary) VALUES (?,?,?,?,?,?,?,?)',
      id, data.name, data.type, Date.now(), nextPosition('channels'), data.categoryId, Number(data.private), Number(data.temporary))
    if (data.private) setChannelRoles(id, data.roles)
    if (data.temporary) emptySince.set(id, Date.now())
    sendLayout()
    res.status(201).json(channelFor(req.user.id, id))
  })
  api.patch('/channels/:id', admin, json, async (req, res) => {
    const { id } = parse(input.byId, req.params)
    const changes = parse(input.channelChanges, req.body)
    const channel = visible(req.user.id, id)
    need(!channel.direct, 404, 'Ese canal ya no existe.')
    if (changes.roles) setChannelRoles(id, changes.roles)
    run('UPDATE channels SET name = ?, private = ?, max_people = ?, max_screens = ? WHERE id = ?',
      changes.name ?? channel.name, Number(changes.private ?? channel.private),
      changes.maxPeople ?? channel.maxPeople, changes.maxScreens ?? channel.maxScreens, id)
    await accessChanged()
    res.json(channelFor(req.user.id, id))
  })
  api.delete('/channels/:id', admin, async (req, res) => {
    const { id } = parse(input.byId, req.params)
    need(!one('SELECT 1 FROM channels WHERE id = ? AND direct = 1', id), 404, 'Ese canal ya no existe.')
    await deleteChannel(id)
    res.json({ ok: true })
  })

  api.post('/categories', admin, json, (req, res) => {
    const { name } = parse(input.named, req.body)
    const id = randomUUID()
    run('INSERT INTO categories VALUES (?,?,?)', id, name, nextPosition('categories'))
    sendLayout()
    res.status(201).json({ id, name })
  })
  api.patch('/categories/:id', admin, json, (req, res) => {
    const { id } = parse(input.byId, req.params)
    need(run('UPDATE categories SET name = ? WHERE id = ?', parse(input.named, req.body).name, id).changes, 404, 'Esa categoría ya no existe.')
    sendLayout()
    res.json({ ok: true })
  })
  api.delete('/categories/:id', admin, (req, res) => {
    run('DELETE FROM categories WHERE id = ?', parse(input.byId, req.params).id) // Its channels stay, without a category.
    sendLayout()
    res.json({ ok: true })
  })
  api.put('/layout', admin, json, (req, res) => {
    const { categories, channels } = parse(input.layout, req.body)
    for (const c of channels) need(!c.categoryId || one('SELECT 1 FROM categories WHERE id = ?', c.categoryId), 400, 'Esa categoría ya no existe.')
    categories.forEach((id, i) => run('UPDATE categories SET position = ? WHERE id = ?', i, id))
    channels.forEach((c, i) => run('UPDATE channels SET position = ?, category_id = ? WHERE id = ? AND direct = 0', i, c.categoryId, c.id))
    sendLayout()
    res.json({ ok: true })
  })

  const roleName = (name: string, except = '') =>
    need(!one('SELECT 1 FROM roles WHERE name = ? AND id != ?', name, except), 409, 'Ya hay un equipo con ese nombre.')
  api.post('/roles', admin, json, (req, res) => {
    const { name } = parse(input.named, req.body)
    roleName(name)
    const id = randomUUID()
    run('INSERT INTO roles VALUES (?,?)', id, name)
    broadcast({ t: 'roles', roles: roles() })
    res.status(201).json({ id, name })
  })
  api.patch('/roles/:id', admin, json, (req, res) => {
    const { id } = parse(input.byId, req.params)
    const { name } = parse(input.named, req.body)
    roleName(name, id)
    need(run('UPDATE roles SET name = ? WHERE id = ?', name, id).changes, 404, 'Ese equipo ya no existe.')
    broadcast({ t: 'roles', roles: roles() })
    res.json({ ok: true })
  })
  api.delete('/roles/:id', admin, async (req, res) => {
    run('DELETE FROM roles WHERE id = ?', parse(input.byId, req.params).id)
    broadcast({ t: 'roles', roles: roles() })
    broadcast({ t: 'members', members: members() })
    await accessChanged()
    res.json({ ok: true })
  })
  api.put('/members/:id/roles', admin, json, async (req, res) => {
    const { id } = parse(input.byId, req.params)
    const { roles: ids } = parse(input.memberRoles, req.body)
    need(one('SELECT 1 FROM users WHERE id = ? AND disabled = 0', id), 404, 'Esa persona ya no está.')
    for (const role of ids) need(one('SELECT 1 FROM roles WHERE id = ?', role), 400, 'Ese equipo ya no existe.')
    run('DELETE FROM user_roles WHERE user_id = ?', id)
    for (const role of new Set(ids)) run('INSERT INTO user_roles VALUES (?,?)', id, role)
    broadcast({ t: 'members', members: members() })
    await accessChanged()
    res.json({ ok: true })
  })

  api.delete('/members/:id', admin, async (req, res) => {
    const { id } = parse(input.byId, req.params)
    need(id !== req.user.id, 400, 'No puedes expulsarte a ti mismo.')
    run('UPDATE users SET disabled = 1 WHERE id = ?', id)
    run('DELETE FROM sessions WHERE user_id = ?', id)
    for (const ws of clients()) if (ws.userId === id) ws.close(4001)
    await enforceRooms() // A disabled account sees no channel.
    broadcast({ t: 'members', members: members() })
    res.json({ ok: true })
  })

  api.get('/channels/:id/messages', (req, res) => {
    const { id } = parse(input.byId, req.params)
    visible(req.user.id, id)
    const { before = Number.MAX_SAFE_INTEGER, since } = parse(input.history, req.query)
    res.json(complete(since
      ? all<Message>(`${MESSAGE} WHERE m.channel_id = ? AND m.id >= ? AND m.id < ? ORDER BY m.id`, id, since, before)
      : all<Message>(`${MESSAGE} WHERE m.channel_id = ? AND m.id < ? ORDER BY m.id DESC LIMIT 50`, id, before).reverse()))
  })
  api.post('/channels/:id/messages', json, (req, res) => {
    const channel = parse(input.byId, req.params).id
    const { text, fileId = null, replyTo = null } = parse(input.newMessage, req.body)
    if (visible(req.user.id, channel, 'text').direct) {
      need(one('SELECT 1 FROM channel_members m JOIN users u ON u.id = m.user_id WHERE m.channel_id = ? AND u.id != ? AND u.disabled = 0',
        channel, req.user.id), 409, 'Esa persona ya no está en el equipo.')
    }
    if (fileId) {
      need(one('SELECT 1 FROM files WHERE id = ? AND user_id = ?', fileId, req.user.id) &&
        !one('SELECT 1 FROM messages WHERE file_id = ?', fileId), 400, 'Archivo no válido.')
    }
    // Quoting a message of another channel would show its text here.
    if (replyTo) need(one('SELECT 1 FROM messages WHERE id = ? AND channel_id = ?', replyTo, channel), 400, 'El mensaje al que respondes ya no existe.')
    const { lastInsertRowid } = run('INSERT INTO messages (channel_id, user_id, text, file_id, created, reply_to) VALUES (?,?,?,?,?,?)',
      channel, req.user.id, text, fileId, Date.now(), replyTo)
    saveMentions(lastInsertRowid, channel, req.user.id, text)
    const message = messageById(lastInsertRowid)
    broadcast({ t: 'message', message }, channel)
    res.status(201).json(message)
  })

  interface Stored { id: number; user_id: string; file_id: string | null; channel_id: string }
  /** The message, if it exists and this person can see its channel. */
  const seenMessage = (req: Request) => {
    const { id } = parse(input.byMessage, req.params)
    const m = one<Stored>('SELECT * FROM messages WHERE id = ?', id)
    need(m && channelFor(req.user.id, m.channel_id), 404, 'Ese mensaje ya no existe.')
    return m
  }
  const updated = (m: Stored) => {
    const message = messageById(m.id)
    broadcast({ t: 'message-updated', message }, m.channel_id)
    return message
  }
  api.patch('/messages/:id', json, (req, res) => {
    const m = seenMessage(req)
    const { text } = parse(input.editMessage, req.body)
    need(m.user_id === req.user.id, 403, 'Solo puedes editar tus mensajes.')
    need(text || m.file_id, 400, 'El mensaje está vacío.')
    run('UPDATE messages SET text = ?, edited = ? WHERE id = ?', text, Date.now(), m.id)
    saveMentions(m.id, m.channel_id, m.user_id, text)
    res.json(updated(m))
    // Quotes of it show the new text.
    for (const r of all<Stored>('SELECT * FROM messages WHERE reply_to = ?', m.id)) updated(r)
  })
  api.delete('/messages/:id', async (req, res) => {
    const m = seenMessage(req)
    const direct = one('SELECT 1 FROM channels WHERE id = ? AND direct = 1', m.channel_id)
    need(m.user_id === req.user.id || (req.user.admin && !direct), 403, 'No puedes borrar ese mensaje.')
    const replies = all<Stored>('SELECT * FROM messages WHERE reply_to = ?', m.id)
    run('DELETE FROM messages WHERE id = ?', m.id)
    await removeFile(m.file_id)
    broadcast({ t: 'message-deleted', id: m.id, channelId: m.channel_id }, m.channel_id)
    for (const r of replies) updated(r)
    res.json({ ok: true })
  })
  api.post('/messages/:id/reactions', json, (req, res) => {
    const m = seenMessage(req)
    const { emoji } = parse(input.reaction, req.body)
    if (!run('DELETE FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?', m.id, req.user.id, emoji).changes) {
      run('INSERT INTO reactions VALUES (?,?,?)', m.id, req.user.id, emoji)
    }
    res.json(updated(m))
  })
  api.post('/channels/:id/read', json, (req, res) => {
    const channel = visible(req.user.id, parse(input.byId, req.params).id)
    run(`INSERT INTO reads VALUES (?,?,?) ON CONFLICT (user_id, channel_id) DO UPDATE SET last_id = max(last_id, excluded.last_id)`,
      req.user.id, channel.id, parse(input.read, req.body).id)
    res.json({ ok: true })
  })
  /** Who can be mentioned here. */
  api.get('/channels/:id/people', (req, res) => {
    const channel = visible(req.user.id, parse(input.byId, req.params).id)
    res.json(members().filter((m) => channelFor(m.id, channel.id)).map((m) => m.id))
  })
  api.get('/search', (req, res) => {
    const { q } = parse(input.search, req.query)
    res.json(complete(all<Message>(`${MESSAGE} JOIN channels c ON c.id = m.channel_id
      WHERE ${SEES} AND (instr(fold(m.text), fold(?)) OR instr(fold(f.name), fold(?))) ORDER BY m.id DESC LIMIT 50`, req.user.id, q, q)))
  })
  api.post('/direct/:id', (req, res) => {
    const { id } = parse(input.byId, req.params)
    need(id !== req.user.id && one('SELECT 1 FROM users WHERE id = ? AND disabled = 0', id), 404, 'Esa persona no está.')
    const pair = [req.user.id, id].sort().join(':') // One conversation per pair.
    let channel = one<{ id: string }>('SELECT id FROM channels WHERE direct = 1 AND name = ?', pair)
    if (!channel) {
      channel = { id: randomUUID() }
      run("INSERT INTO channels (id, name, type, created, private, direct) VALUES (?,?,'text',?,1,1)", channel.id, pair, Date.now())
      for (const user of [req.user.id, id]) run('INSERT INTO channel_members VALUES (?,?)', channel.id, user)
      sendLayout()
    }
    res.json({ ...channelFor(req.user.id, channel.id), ...peerOf(channel.id, req.user.id) })
  })

  api.post('/files', async (req, res) => {
    const name = parse(input.upload, req.query).name.replace(/[\\/\p{Cc}]/gu, '_').slice(0, 200) || 'archivo'
    const tooBig = () => new HttpError(413, `El archivo supera el límite de ${Math.round(maxUpload / 1048576)} MB.`)
    if (Number(req.headers['content-length']) > maxUpload) throw tooBig()
    const id = randomUUID(), path = join(filesDir, id)
    let size = 0
    const count = new Transform({
      transform(chunk: Buffer, _enc, done) { size += chunk.length; done(size > maxUpload ? tooBig() : null, chunk) },
    })
    try {
      await pipeline(req, count, createWriteStream(path, { flags: 'wx' }))
    } catch (e) {
      await rm(path, { force: true })
      throw e
    }
    const mime = String(req.headers['content-type'] ?? '').split(';')[0] || 'application/octet-stream'
    run('INSERT INTO files VALUES (?,?,?,?,?)', id, req.user.id, name, mime, size)
    res.status(201).json({ id, name, size })
  })
  api.get('/files/:id', (req, res) => {
    const f = one<{ id: string; name: string; mime: string; user_id: string; channel: string | null }>(
      'SELECT f.*, m.channel_id channel FROM files f LEFT JOIN messages m ON m.file_id = f.id WHERE f.id = ?', parse(input.byId, req.params).id)
    // Sent files follow their channel; one not sent yet belongs to whoever uploaded it.
    need(f && (f.channel ? channelFor(req.user.id, f.channel) : f.user_id === req.user.id), 404, 'Ese archivo ya no existe.')
    const inline = INLINE.has(f.mime) // Anything else (HTML, SVG…) could run scripts on our origin.
    res.attachment(f.name)
    if (inline) res.set('Content-Disposition', 'inline')
    res.type(inline ? f.mime : 'application/octet-stream')
    res.set('Cache-Control', 'private, max-age=86400')
    res.sendFile(f.id, { root: filesDir, dotfiles: 'deny' })
  })

  api.post('/voice/:id/token', async (req, res) => {
    const channel = room(req.user.id, parse(input.byId, req.params).id)
    const inside = await participants(channel.id)
    need(inside.length < channel.maxPeople || inside.some((p) => p.identity === req.user.id), 409, 'La sala está llena.')
    const token = new AccessToken(livekit.key, livekit.secret, { identity: req.user.id, name: req.user.name, ttl: '1m' })
    // No screen yet: POST /voice/:id/screen grants it while there is a free slot.
    token.addGrant({ roomJoin: true, room: channel.id, ...permission(BASE_SOURCES) })
    res.json({ url: livekit.url, token: await token.toJwt() })
  })
  api.post('/voice/:id/screen', async (req, res) => {
    const channel = room(req.user.id, parse(input.byId, req.params).id)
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
    const channel = room(req.user.id, parse(input.byId, req.params).id)
    await rooms.updateParticipant(channel.id, req.user.id, { permission: permission(BASE_SOURCES) }).catch(() => {}) // Already gone.
    res.json({ ok: true })
  })

  // ---- moderation. Private calls have no moderator. ----
  const moderated = async (req: Request) => {
    const { id, user } = parse(input.participant, req.params)
    const channel = room(req.user.id, id)
    need(!channel.direct, 404, 'Ese canal ya no existe.')
    const target = (await participants(id)).find((p) => p.identity === user)
    need(target, 404, 'Esa persona ya no está en la sala.')
    return { channel, target }
  }
  const tell = (userId: string, event: ServerEvent) => { for (const ws of clients()) if (ws.userId === userId) send(ws, event) }
  api.post('/voice/:id/participants/:user/mute', admin, async (req, res) => {
    const { channel, target } = await moderated(req)
    for (const t of target.tracks) {
      if (t.source === TrackSource.MICROPHONE && !t.muted) await rooms.mutePublishedTrack(channel.id, target.identity, t.sid, true)
    }
    tell(target.identity, { t: 'muted', channelId: channel.id })
    res.json({ ok: true })
  })
  api.delete('/voice/:id/participants/:user', admin, async (req, res) => {
    const { channel, target } = await moderated(req)
    await rooms.removeParticipant(channel.id, target.identity)
    res.json({ ok: true })
  })
  api.post('/voice/:id/participants/:user/move', admin, json, async (req, res) => {
    const { channel, target } = await moderated(req)
    const to = callable(target.identity, parse(input.move, req.body).to)
    need(to && !to.direct && to.id !== channel.id, 400, 'Esa persona no puede entrar en esa sala.')
    tell(target.identity, { t: 'move', from: channel.id, channelId: to.id })
    // Their app changes rooms by itself; if it doesn't, they are taken out of this one.
    setTimeout(() => { rooms.removeParticipant(channel.id, target.identity).catch(() => {}) }, moveMs).unref()
    res.json({ ok: true })
  })

  api.use((_req, _res, next) => next(new HttpError(404, 'No existe.')))
  const dist = resolve(import.meta.dirname, '../dist')
  if (existsSync(dist)) {
    app.use(express.static(dist))
    app.use((req: Request, res: Response, next: express.NextFunction) => (req.method === 'GET' ? res.sendFile('index.html', { root: dist }) : next()))
  }
  const failed: ErrorRequestHandler = (err: Error & { status?: number }, _req, res, next) => {
    if (res.headersSent) return next(err)
    const status = err.status ?? 500
    if (status >= 500) console.error(err)
    res.status(status).json({ error: status >= 500 ? 'Error del servidor.' : err.message })
  }
  app.use(failed)

  const server = createServer(app)
  server.requestTimeout = 0 // Large uploads on slow connections.
  server.on('upgrade', (req, socket, head) => {
    let sameOrigin = false
    try { sameOrigin = new URL(req.headers.origin ?? '').host === req.headers.host } catch { /* missing or malformed */ }
    const user = req.url === '/ws' && sameOrigin ? userFrom(req) : null
    if (!user) return socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n')
    wss.handleUpgrade(req, socket, head, (socket) => {
      const ws = Object.assign(socket, { userId: user.id, session: user.session, voice: null as string | null, alive: true })
      ws.on('pong', () => { ws.alive = true })
      ws.on('error', () => ws.terminate())
      ws.on('close', sendPresence)
      ws.on('message', (raw) => {
        let data: unknown
        try { data = JSON.parse(String(raw)) } catch { return }
        const event = input.clientEvent.safeParse(data)
        if (!event.success) return
        const { channelId } = event.data
        const ok = channelId && callable(ws.userId, channelId)
        ws.voice = ok ? channelId : null
        sendPresence()
      })
      sendPresence()
    })
  })
  const heartbeat = setInterval(() => {
    for (const ws of clients()) {
      if (!ws.alive) { ws.terminate(); continue }
      ws.alive = false
      ws.ping()
    }
  }, 30_000)

  let sweeping = false
  const sweep = setInterval(async () => {
    if (sweeping) return
    sweeping = true
    try {
      await enforceRooms()
      for (const { id } of all<{ id: string }>('SELECT id FROM channels WHERE temporary = 1')) {
        if ([...clients()].some((ws) => ws.voice === id)) { emptySince.delete(id); continue }
        const since = emptySince.get(id) ?? Date.now() // After a restart the wait starts again.
        emptySince.set(id, since)
        if (Date.now() - since >= temporaryGraceMs) await deleteChannel(id)
      }
    } catch (e) {
      console.error(e)
    } finally {
      sweeping = false
    }
  }, sweepMs)

  const close = async () => {
    clearInterval(heartbeat)
    clearInterval(sweep)
    for (const ws of clients()) ws.terminate()
    server.closeAllConnections()
    await new Promise<unknown>((done) => server.close(done))
    db.close()
  }
  return { server, firstInvite, close }
}
