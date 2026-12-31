import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { createWriteStream, existsSync, linkSync, mkdirSync } from 'node:fs'
import { rm, writeFile } from 'node:fs/promises'
import { createServer, type IncomingMessage } from 'node:http'
import { join, resolve } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import express, { type ErrorRequestHandler, type Request, type RequestHandler, type Response } from 'express'
import { AccessToken, RoomServiceClient, TrackSource } from 'livekit-server-sdk'
import { WebSocket, WebSocketServer } from 'ws'
import { z } from 'zod'
import { pieces } from '../shared/code.ts'
import * as input from '../shared/schema.ts'
import { TINYASR_PATH, TRANSCRIPT_MIME } from '../shared/transcription.ts'
import type { Board, BoardElement, BoardSound, Category, Channel, LogEntry, Member, Attached, Message, Position, Presence, Role, ServerEvent, ServerProfile, Unread, User } from '../shared/schema.ts'
import { verifyGoogle, type FindKey } from './google.ts'
import { openDb } from './db.ts'
import { createPush, type Device, type SendPush } from './push.ts'
import { createTranscripts } from './transcripts.ts'
import { newSecret, verify } from './totp.ts'

const derive = promisify(scrypt)
const DAY = 86_400_000
const SESSION_MS = 30 * DAY
const INLINE = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'video/mp4', 'video/webm'])
const sha = (s: string) => createHash('sha256').update(s).digest('hex')

declare global {
  namespace Express { interface Request { user: SessionUser } }
}
type SessionUser = User & { session: string }
type Client = WebSocket & { userId: string; session: string; voice: string | null; muted: boolean; deaf: boolean; camera: boolean; alive: boolean; key: string; board: string | null; visible: boolean }

export interface Options {
  googleClientId?: string
  googleKeys?: FindKey
  dataDir: string
  livekit: { url: string; internalUrl: string; key: string; secret: string }
  maxUpload?: number
  secureCookie?: boolean
  trustProxy?: boolean
  /** How often rooms are checked, and how long a temporary one may stay empty. */
  sweepMs?: number
  temporaryGraceMs?: number
  /** How long each person waits between two sounds of the soundboard. */
  soundGapMs?: number
  /** Who the push services can write to about this server: an https: or mailto: address. */
  pushContact?: string
  /** Where `npm run transcripcion` left the engine and the models. Without them, calls are not transcribed. */
  transcriptionDir?: string
  /** How long a finished transcript waits for the last words, and an empty room for its people. */
  transcriptGraceMs?: number
  /** Replaces the real delivery in the tests. */
  sendPush?: SendPush
}
const MAX_SOUNDS = 48
const MAX_TEMPORARY = 20
const BASE_SOURCES = [TrackSource.CAMERA, TrackSource.MICROPHONE]
const SCREEN_SOURCES = [TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO]
const permission = (sources: TrackSource[]) => ({ canSubscribe: true, canPublish: true, canPublishData: false, canPublishSources: sources })

class HttpError extends Error {
  status: number
  extra: object | undefined
  constructor(status: number, message: string, extra?: object) { super(message); this.status = status; this.extra = extra }
}
/** What the file really is, not what the browser says. */
function imageType(data: Buffer) {
  if (data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png'
  if (data.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return 'image/jpeg'
  if (data.subarray(0, 4).toString() === 'RIFF' && data.subarray(8, 12).toString() === 'WEBP') return 'image/webp'
  return null
}
function isAudio(data: Buffer) {
  const start = data.subarray(0, 4).toString('latin1')
  return start.startsWith('ID3') || start === 'OggS' || (start === 'RIFF' && data.subarray(8, 12).toString('latin1') === 'WAVE')
    || (data[0] === 0xff && (data[1]! & 0xe0) === 0xe0) // An MP3 without a header.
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
    sweepMs = 10_000, temporaryGraceMs = 60_000, soundGapMs = 1000, pushContact = 'mailto:usecord@example.com',
    transcriptionDir = resolve(import.meta.dirname, '../vendor/tinyasr'), transcriptGraceMs = 4000 } = options
  const moveMs = 3000
  const filesDir = resolve(dataDir, 'files')
  mkdirSync(filesDir, { recursive: true })
  const avatarDir = resolve(dataDir, 'avatars')
  mkdirSync(avatarDir, { recursive: true })
  const db = openDb(join(dataDir, 'usecord.db'))
  const rooms = new RoomServiceClient(livekit.internalUrl, livekit.key, livekit.secret)
  const dummyHash = await hashPassword(randomUUID())

  const { one, all, run, together } = db
  const push = createPush(db, pushContact, options.sendPush)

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
  // A private conversation is for its people only: not even administrators get in.
  const SEES = `(EXISTS (SELECT 1 FROM users u WHERE u.id = ? AND u.disabled = 0 AND CASE WHEN c.direct = 1
    THEN EXISTS (SELECT 1 FROM channel_members cm WHERE cm.channel_id = c.id AND cm.user_id = u.id)
    ELSE u.admin = 1 OR c.private = 0 OR EXISTS
      (SELECT 1 FROM channel_roles cr JOIN user_roles ur ON ur.role_id = cr.role_id WHERE cr.channel_id = c.id AND ur.user_id = u.id)
    END))`
  const CHANNEL = `SELECT c.id, c.name, c.type, c.category_id categoryId, c.private, c.temporary,
    c.max_people maxPeople, c.max_screens maxScreens, c.direct, c.grouped FROM channels c`
  const channelFor = (userId: string, id: string) => one<Channel>(`${CHANNEL} WHERE c.id = ? AND ${SEES}`, id, userId)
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
  const roles = () => all<Role>('SELECT id, name FROM roles ORDER BY name')
  const positions = () => all<Position>('SELECT id, name, manages FROM positions ORDER BY name')
  const members = (): Member[] => {
    const links = all<{ user: string; role: string; position: string | null }>('SELECT user_id user, role_id role, position_id position FROM user_roles')
    return all<Member>('SELECT id, name, admin, status, availability, avatar, banner, color, accent, lettering, frame, totp IS NOT NULL twoStep FROM users WHERE disabled = 0 ORDER BY name')
      .map((m) => {
        const mine = links.filter((l) => l.user === m.id)
        return { ...m, roles: mine.map((l) => l.role), positions: Object.fromEntries(mine.flatMap((l) => (l.position ? [[l.role, l.position]] : []))) }
      })
  }
  const FIRST_FILE = (message: string) => `(SELECT name FROM message_files JOIN files ON files.id = file_id WHERE message_id = ${message} ORDER BY position LIMIT 1)`
  const MESSAGE = `SELECT m.id, m.channel_id channelId, m.user_id userId, u.name author, m.text, m.created, m.edited,
    m.reply_to replyTo, ru.name replyAuthor, substr(coalesce(nullif(r.text, ''), ${FIRST_FILE('r.id')}), 1, 140) replyText,
    m.pinned, (SELECT name FROM users WHERE id = m.pinned_by) pinnedBy,
    (SELECT name FROM users WHERE id = m.forwarded_from) forwardedFrom
    FROM messages m JOIN users u ON u.id = m.user_id
    LEFT JOIN messages r ON r.id = m.reply_to LEFT JOIN users ru ON ru.id = r.user_id`
  /** Adds files, reactions and mentions to rows read with MESSAGE. */
  const complete = (rows: Message[]) => {
    const ids = JSON.stringify(rows.map((m) => m.id))
    const among = 'message_id IN (SELECT value FROM json_each(?))'
    const reactions = all<{ message: number; user: string; emoji: string; super: number }>(
      `SELECT message_id message, user_id user, emoji, super FROM reactions WHERE ${among} ORDER BY rowid`, ids)
    const mentions = all<{ message: number; user: string }>(`SELECT message_id message, user_id user FROM mentions WHERE ${among}`, ids)
    const files = all<Attached & { message: number }>(
      `SELECT message_id message, f.id, f.name, f.mime, f.size FROM message_files JOIN files f ON f.id = file_id WHERE ${among} ORDER BY position`, ids)
    for (const m of rows) {
      m.files = files.filter((f) => f.message === m.id).map(({ message: _, ...f }) => f)
      const mine = reactions.filter((r) => r.message === m.id)
      m.reactions = [...new Set(mine.map((r) => r.emoji))].map((emoji) => {
        const same = mine.filter((r) => r.emoji === emoji)
        return { emoji, users: same.map((r) => r.user), supers: same.filter((r) => r.super).map((r) => r.user) }
      })
      m.mentions = mentions.filter((x) => x.message === m.id).map((x) => x.user)
    }
    return rows
  }
  const messageById = (id: number | bigint) => complete(all<Message>(`${MESSAGE} WHERE m.id = ?`, id))[0]!

  /** "@name" and "@todos", only for people who can see the channel: a mention must not reveal it. */
  const saveMentions = (messageId: number | bigint, channelId: string, author: string, text: string) => {
    run('DELETE FROM mentions WHERE message_id = ?', messageId)
    // Code is not talking to anyone.
    text = pieces(text).map((p) => (p.kind === 'text' ? p.text : ' ')).join('')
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

  const mutedBy = (userId: string) => all<{ id: string }>('SELECT channel_id id FROM muted_channels WHERE user_id = ?', userId).map((r) => r.id)

  // ---- realtime ----
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 })
  const clients = () => wss.clients as Set<Client>
  const send = (ws: Client, event: ServerEvent) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(event)) }
  const broadcast = (event: ServerEvent, channelId?: string) => {
    for (const ws of clients()) if (!channelId || channelFor(ws.userId, channelId)) send(ws, event)
  }
  /** To whoever has that whiteboard open. */
  const toBoard = (channelId: string, event: ServerEvent, except?: Client) => {
    for (const ws of clients()) if (ws !== except && ws.board === channelId && channelFor(ws.userId, channelId)) send(ws, event)
  }
  const openBoard = (ws: Client, channelId: string | null) => {
    if (ws.board && ws.board !== channelId) toBoard(ws.board, { t: 'pointer-gone', channelId: ws.board, key: ws.key }, ws)
    ws.board = channelId && channelFor(ws.userId, channelId) ? channelId : null
    if (ws.board) send(ws, { t: 'board-open', channelId: ws.board })
  }
  /** What each voice room is doing, written by someone inside. */
  const topics = new Map<string, string>()
  /** Since when each voice room has had someone in it. */
  const occupied = new Map<string, number>()
  const presenceFor = (userId: string): Presence => {
    const online = new Set<string>(), voice: Record<string, string> = {}, muted: string[] = [], deaf: string[] = [], cameras: string[] = []
    for (const ws of clients()) {
      if (ws.readyState !== 1) continue
      online.add(ws.userId)
      if (!ws.voice || !channelFor(userId, ws.voice)) continue
      voice[ws.userId] = ws.voice
      if (ws.muted) muted.push(ws.userId)
      if (ws.deaf) deaf.push(ws.userId)
      if (ws.camera) cameras.push(ws.userId)
    }
    const seen = Object.fromEntries([...topics].filter(([id]) => channelFor(userId, id)))
    const now = Date.now()
    const ages = Object.fromEntries([...occupied].filter(([id]) => channelFor(userId, id)).map(([id, since]) => [id, now - since]))
    const transcribing = Object.fromEntries(Object.entries(transcripts.active()).filter(([id]) => channelFor(userId, id)))
    return { t: 'presence', online: [...online], voice, muted, deaf, cameras, topics: seen, ages, transcribing }
  }
  const inRoom = (id: string, userId?: string) => [...clients()].some((ws) => ws.readyState === 1 && ws.voice === id && (!userId || ws.userId === userId))
  const sendPresence = () => {
    transcripts.watch()
    for (const id of topics.keys()) if (!inRoom(id)) topics.delete(id) // A room's status goes with its last person.
    for (const id of occupied.keys()) if (!inRoom(id)) occupied.delete(id)
    for (const ws of clients()) if (ws.readyState === 1 && ws.voice && !occupied.has(ws.voice)) occupied.set(ws.voice, Date.now())
    for (const ws of clients()) send(ws, presenceFor(ws.userId))
  }
  /** A mention or a private message, on every device of that person where useCord isn't on screen. */
  const pushMessage = (message: Message) => {
    const { id, channelId, userId, author, text, files } = message
    const devices = all<Device & { user: string; session: string; preview: number }>(
      `SELECT p.endpoint, p.p256dh, p.auth, p.preview, p.session, u.id user FROM push_subscriptions p
      JOIN sessions s ON s.hash = p.session AND s.expires > ? JOIN users u ON u.id = s.user_id
      WHERE u.id != ? AND u.availability != 'dnd'
        AND NOT EXISTS (SELECT 1 FROM muted_channels mc WHERE mc.user_id = u.id AND mc.channel_id = ?) AND (EXISTS (SELECT 1 FROM mentions x WHERE x.message_id = ? AND x.user_id = u.id)
        OR EXISTS (SELECT 1 FROM channel_members cm JOIN channels c ON c.id = cm.channel_id AND c.direct = 1 WHERE c.id = ? AND cm.user_id = u.id))`,
      Date.now(), userId, channelId, id, channelId)
    for (const device of devices) {
      const channel = channelFor(device.user, channelId) as (Channel & { grouped: number }) | undefined
      if (!channel || [...clients()].some((ws) => ws.readyState === 1 && ws.visible && ws.session === device.session)) continue
      push.send(device, {
        title: !channel.direct ? `${author} en #${channel.name}` : channel.grouped ? `${author} en ${asSeen(channel, device.user).name}` : author,
        body: device.preview ? [...(text || files[0]?.name || '')].slice(0, 140).join('') : 'Mensaje nuevo',
        tag: channelId, channel: channelId,
      }, DAY / 1000)
    }
  }
  const sendLayout = () => { for (const ws of clients()) send(ws, { t: 'channels', ...layoutFor(ws.userId) }) }

  // ---- calls ----
  /** A voice channel, or a private conversation, that this person can see. */
  const callable = (userId: string, id: string) => {
    const channel = channelFor(userId, id)
    // Groups have no calls yet.
    return channel && (channel.type === 'voice' || (channel.direct && !(channel as { grouped?: number }).grouped)) ? channel : undefined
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
    for (const ws of clients()) {
      if (ws.voice && !channelFor(ws.userId, ws.voice)) ws.voice = null
      if (ws.board && !channelFor(ws.userId, ws.board)) openBoard(ws, null)
    }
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

  const transcripts = createTranscripts({
    db, filesDir, engineDir: transcriptionDir, graceMs: transcriptGraceMs,
    people: (channelId) => [...clients()].filter((ws) => ws.readyState === 1 && ws.voice === channelId).map((ws) => ws.userId),
    need, parse,
    changed: () => sendPresence(),
    announce: (id) => { announce(id) },
    tell: (channelId, event) => {
      for (const ws of clients()) if (ws.voice === channelId && channelFor(ws.userId, channelId)) send(ws, event)
    },
    broadcast,
    fileChannel: (userId, fileId) => {
      const sent = one<{ channel: string }>(`SELECT m.channel_id channel FROM files f JOIN message_files mf ON mf.file_id = f.id
        JOIN messages m ON m.id = mf.message_id WHERE f.id = ? AND f.mime = ?`, fileId, TRANSCRIPT_MIME)
      return sent && channelFor(userId, sent.channel) ? sent.channel : undefined
    },
  })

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
    const referrer = options.googleClientId ? (secureCookie ? 'strict-origin-when-cross-origin' : 'no-referrer-when-downgrade') : 'same-origin'
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': referrer })
    next()
  })
  const api = express.Router()
  app.use('/api', api)
  const json = express.json({ limit: '64kb' })
  /** The longest message fits even if every character is escaped. */
  const messageJson = express.json({ limit: '256kb' })

  // For the reverse proxy and the monitor: no session, nothing private.
  api.get('/health', (_req, res) => { one('SELECT 1'); res.json({ ok: true }) })

  function register(res: Response, name: string, email: string, code: string, hash: string, googleSub: string | null) {
    const invite = one<{ admin: number }>('SELECT admin FROM invites WHERE code = ? AND uses_left > 0 AND expires > ?', code, Date.now())
    need(invite, 403, 'La invitación no es válida o ha caducado.')
    need(!one('SELECT 1 FROM users WHERE name = ?', name), 409, 'Ese nombre ya está en uso.')
    need(!one('SELECT 1 FROM users WHERE email = ?', email), 409, 'Ese correo ya está registrado. Usa tu método de acceso original.')
    const id = randomUUID()
    run('INSERT INTO users (id, name, password, admin, created, email, google_sub) VALUES (?,?,?,?,?,?,?)',
      id, name, hash, invite.admin, Date.now(), email, googleSub)
    run('UPDATE invites SET uses_left = uses_left - 1 WHERE code = ?', code)
    startSession(res, id)
    broadcast({ t: 'members', members: members() })
    res.status(201).json({ ok: true })
  }

  api.post('/register', limit, json, async (req, res) => {
    const { name, email, password, invite } = parse(input.registration, req.body)
    register(res, name, email, invite, await hashPassword(password), null)
  })

  // Guessing codes is limited per account too, not only per address.
  const wrongCodes = new Map<string, number[]>()
  const secondStep = (userId: string, secret: string, used: number, code: string) => {
    const now = Date.now()
    const recent = (wrongCodes.get(userId) ?? []).filter((t) => t > now - 600_000)
    need(recent.length < 10, 429, 'Demasiados códigos equivocados. Espera unos minutos.')
    const step = verify(secret, code, used)
    if (step !== null) run('UPDATE users SET totp_used = ? WHERE id = ?', step, userId)
    // Or one of the backup codes, which works once.
    else if (!run('DELETE FROM backup_codes WHERE user_id = ? AND hash = ?', userId, sha(code.toLowerCase())).changes) {
      wrongCodes.set(userId, [...recent, now])
      throw new HttpError(401, 'El código no es válido.', { needCode: true })
    }
    wrongCodes.delete(userId)
  }

  type SignIn = { id: string; totp: string | null; totp_used: number }
  function signIn(res: Response, user: SignIn, code?: string) {
    if (user.totp) {
      if (!code) throw new HttpError(401, 'Escribe el código de tu aplicación de autenticación o uno de respaldo.', { needCode: true })
      secondStep(user.id, user.totp, user.totp_used, code)
    }
    startSession(res, user.id)
    res.json({ ok: true })
  }

  api.post('/login', limit, json, async (req, res) => {
    const { name, password, code } = parse(input.login, req.body)
    const field = name.includes('@') ? 'email' : 'name'
    const stored = one<{ id: string; password: string }>(
      `SELECT id, password FROM users WHERE ${field} = ? AND disabled = 0 AND google_sub IS NULL`, name)
    const ok = await checkPassword(password, stored?.password ?? dummyHash)
    need(stored && ok, 401, 'Datos de acceso incorrectos.')
    const user = one<SignIn>('SELECT id, totp, totp_used FROM users WHERE id = ? AND password = ? AND disabled = 0', stored.id, stored.password)
    need(user, 401, 'Vuelve a iniciar sesión.')
    signIn(res, user, code)
  })

  // Bind Google's nonce to this browser. Keep it through retries of the second step.
  const challenges = new Map<string, number>()
  const { googleClientId } = options
  api.get('/google', (_req, res) => {
    res.set('Cache-Control', 'no-store')
    if (!googleClientId) return res.json({ clientId: null })
    const now = Date.now()
    for (const [key, expires] of challenges) if (expires <= now) challenges.delete(key)
    need(challenges.size < 10000, 429, 'Vuelve a intentarlo en unos minutos.')
    const token = randomBytes(32).toString('base64url')
    const nonce = sha(token)
    challenges.set(nonce, now + 600_000)
    res.cookie('googleChallenge', token, { ...cookie, maxAge: 600_000 })
    res.json({ clientId: googleClientId, nonce })
  })
  async function googleAccount(req: Request, credential: string) {
    need(googleClientId, 403, 'El acceso con Google no está configurado.')
    const token = /(?:^|;\s*)googleChallenge=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1]
    const nonce = sha(token ?? '')
    const retry = 'Vuelve a identificarte con Google.'
    need(challenges.has(nonce), 401, retry)
    const identity = await verifyGoogle(credential, googleClientId, options.googleKeys).catch(() => null)
    need(identity && identity.nonce === nonce, 401, retry)
    return identity
  }
  function checkChallenge(nonce: string) {
    need((challenges.get(nonce) ?? 0) > Date.now(), 401, 'Vuelve a identificarte con Google.')
  }
  api.post('/google', limit, json, async (req, res) => {
    const { credential, registration, code } = parse(input.googleLogin, req.body)
    const { sub, email, nonce } = await googleAccount(req, credential)
    checkChallenge(nonce)
    const user = one<SignIn & { disabled: number }>('SELECT id, disabled, totp, totp_used FROM users WHERE google_sub = ?', sub)
    need(!user?.disabled, 403, 'Esta cuenta está desactivada.')
    if (user) {
      signIn(res, user, code)
    } else {
      need(registration, 403, 'Para crear una cuenta con Google, elige «Tengo una invitación».')
      register(res, registration.name, email, registration.invite, dummyHash, sub)
    }
    challenges.delete(nonce)
  })

  const endSessions = (userId: string, except = '') => {
    run('DELETE FROM sessions WHERE user_id = ? AND hash != ?', userId, except)
    for (const ws of clients()) if (ws.userId === userId && ws.session !== except) ws.close(4001)
  }
  // A recovery link from an administrator. Two-step verification still applies afterwards.
  api.post('/reset', limit, json, async (req, res) => {
    const { code, password } = parse(input.reset, req.body)
    const hash = await hashPassword(password)
    const found = one<{ user_id: string }>(`SELECT r.user_id FROM resets r JOIN users u ON u.id = r.user_id
      WHERE r.hash = ? AND r.expires > ? AND u.disabled = 0`, sha(code), Date.now())
    need(found, 403, 'El enlace no es válido o ha caducado.')
    run('DELETE FROM resets WHERE user_id = ?', found.user_id)
    run('UPDATE users SET password = ?, google_sub = NULL WHERE id = ?', hash, found.user_id)
    endSessions(found.user_id)
    res.json({ name: one<{ name: string }>('SELECT name FROM users WHERE id = ?', found.user_id)!.name })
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
  const serverProfile = () => one<ServerProfile>('SELECT name, CASE WHEN photo IS NULL THEN 0 ELSE revision END avatar, theme FROM server_profile')!
  api.get('/server/avatar', (_req, res) => {
    const { photo } = one<{ photo: Uint8Array | null }>('SELECT photo FROM server_profile')!
    need(photo, 404, 'No hay foto.')
    const bytes = Buffer.from(photo)
    res.set('Cache-Control', 'private, no-cache').type(imageType(bytes)!).send(bytes)
  })
  api.get('/me', (req, res) => {
    const { id, name, admin } = req.user
    const { twoStep, email, google } = one<{ twoStep: number; email: string | null; google: number }>(
      'SELECT totp IS NOT NULL twoStep, email, google_sub IS NOT NULL google FROM users WHERE id = ?', id)!
    res.json({ server: serverProfile(), user: { id, name, admin, twoStep, email, google: !!google }, ...layoutFor(id), roles: roles(), positions: positions(), members: members(), unread: unreadFor(id), muted: mutedBy(id), maxUpload })
  })

  // Notices with the app closed. The subscription belongs to the session, so signing out or being removed ends them.
  api.get('/push', (_req, res) => { res.json({ key: push.publicKey }) })
  api.put('/push', json, (req, res) => {
    const { endpoint, keys, preview } = parse(input.pushSubscription, req.body)
    // Also replaces this browser's subscription from an earlier session.
    run('INSERT OR REPLACE INTO push_subscriptions (session, endpoint, p256dh, auth, preview) VALUES (?,?,?,?,?)',
      req.user.session, endpoint, keys.p256dh, keys.auth, Number(preview))
    res.json({ ok: true })
  })
  api.delete('/push', (req, res) => {
    run('DELETE FROM push_subscriptions WHERE session = ?', req.user.session)
    res.json({ ok: true })
  })
  api.post('/push/test', async (req, res) => {
    const device = one<Device>('SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE session = ?', req.user.session)
    need(device, 409, 'Activa antes los avisos en este dispositivo.')
    need(await push.send(device, { title: serverProfile().name, body: 'Los avisos funcionan en este dispositivo.', tag: 'test' }, 60),
      502, 'No se pudo entregar el aviso. Desactívalos y vuelve a activarlos.')
    res.json({ ok: true })
  })

  const log = (req: Request, action: string, target = '') =>
    run('INSERT INTO audit (actor_id, action, target, created) VALUES (?,?,?,?)', req.user.id, action, target, Date.now())
  const nameOf = (table: 'users' | 'channels' | 'categories' | 'roles' | 'positions', id: string) =>
    one<{ name: string }>(`SELECT name FROM ${table} WHERE id = ?`, id)?.name ?? ''
  const membersChanged = () => broadcast({ t: 'members', members: members() })
  const passwordIsRight = async (req: Request, password: string) => {
    const { password: stored } = one<{ password: string }>('SELECT password FROM users WHERE id = ?', req.user.id)!
    need(await checkPassword(password, stored), 403, 'La contraseña no es correcta.')
  }

  api.patch('/server', admin, express.json({ limit: '512kb' }), (req, res) => {
    const { name, photo, theme } = parse(input.serverUpdate, req.body)
    if (photo !== undefined) {
      const bytes = photo === null ? null : Buffer.from(photo, 'base64')
      need(bytes === null || imageType(bytes), 400, 'La foto tiene que ser PNG, JPEG o WebP.')
      run('UPDATE server_profile SET photo = ?, revision = revision + 1', bytes)
    }
    run('UPDATE server_profile SET name = ?, theme = coalesce(?, theme)', name, theme ?? null)
    log(req, 'Editó el perfil del servidor', name)
    const server = serverProfile()
    broadcast({ t: 'server', server })
    res.json(server)
  })

  api.patch('/me', json, (req, res) => {
    const { name, status, availability } = parse(input.profile, req.body)
    need(!one('SELECT 1 FROM users WHERE name = ? AND id != ?', name, req.user.id), 409, 'Ese nombre ya está en uso.')
    run('UPDATE users SET name = ?, status = ?, availability = coalesce(?, availability) WHERE id = ?', name, status, availability ?? null, req.user.id)
    membersChanged()
    sendLayout() // Private conversations are named after the other person.
    res.json({ ok: true })
  })
  api.put('/me/avatar', express.raw({ type: () => true, limit: input.MAX_ANIMATED_AVATAR_MB * 1048576 }), async (req, res) => {
    const data = parse(input.avatarImage, req.body)
    const animated = input.animatedImage(data)
    need(animated || data.length <= 1048576, 413, 'La foto fija admite hasta 1 MB.')
    need(animated || imageType(req.body), 400, 'La foto tiene que ser GIF, PNG, JPEG o WebP.')
    await writeFile(join(avatarDir, req.user.id), req.body)
    run('UPDATE users SET avatar = avatar + 1 WHERE id = ?', req.user.id)
    membersChanged()
    res.json({ ok: true })
  })
  api.delete('/me/avatar', async (req, res) => {
    run('UPDATE users SET avatar = 0 WHERE id = ?', req.user.id)
    await rm(join(avatarDir, req.user.id), { force: true })
    membersChanged()
    res.json({ ok: true })
  })
  api.get('/avatars/:id', (req, res, next) => {
    const { id } = parse(input.byId, req.params)
    res.set({ 'Cache-Control': 'private, no-cache', 'Content-Type': 'application/octet-stream' })
    res.sendFile(id, { root: avatarDir }, (err) => err && next(new HttpError(404, 'No hay foto.')))
  })
  // Beside the photos, so the backups already include them.
  const bannerFile = (id: string) => id + '.banner'
  const isGif = (data: Buffer) => ['GIF87a', 'GIF89a'].includes(data.subarray(0, 6).toString('latin1'))
  api.put('/me/banner', express.raw({ type: () => true, limit: input.MAX_BANNER_MB * 1048576 }), async (req, res) => {
    need(Buffer.isBuffer(req.body) && (imageType(req.body) || isGif(req.body)), 400, 'El banner tiene que ser GIF, PNG, JPEG o WebP.')
    await writeFile(join(avatarDir, bannerFile(req.user.id)), req.body)
    run('UPDATE users SET banner = ? WHERE id = ?', Date.now(), req.user.id)
    membersChanged()
    res.json({ ok: true })
  })
  api.delete('/me/banner', async (req, res) => {
    run('UPDATE users SET banner = 0 WHERE id = ?', req.user.id)
    await rm(join(avatarDir, bannerFile(req.user.id)), { force: true })
    membersChanged()
    res.json({ ok: true })
  })
  api.get('/banners/:id', (req, res, next) => {
    const { id } = parse(input.byId, req.params)
    res.set({ 'Cache-Control': 'private, max-age=60', 'Content-Type': 'application/octet-stream' })
    res.sendFile(bannerFile(id), { root: avatarDir }, (err) => err && next(new HttpError(404, 'No hay banner.')))
  })
  api.put('/me/colors', json, (req, res) => {
    const { color, accent } = parse(input.profileColors, req.body)
    run('UPDATE users SET color = ?, accent = ? WHERE id = ?', color, accent, req.user.id)
    membersChanged()
    res.json({ ok: true })
  })
  api.delete('/me/colors', (req, res) => {
    run('UPDATE users SET color = NULL, accent = NULL WHERE id = ?', req.user.id)
    membersChanged()
    res.json({ ok: true })
  })
  api.put('/me/look', json, (req, res) => {
    const { lettering, frame } = parse(input.profileLook, req.body)
    run('UPDATE users SET lettering = ?, frame = ? WHERE id = ?', lettering, frame, req.user.id)
    membersChanged()
    res.json({ ok: true })
  })
  api.post('/me/password', json, async (req, res) => {
    const { current, next } = parse(input.passwordChange, req.body)
    await passwordIsRight(req, current)
    run('UPDATE users SET password = ? WHERE id = ?', await hashPassword(next), req.user.id)
    run('DELETE FROM resets WHERE user_id = ?', req.user.id)
    endSessions(req.user.id, req.user.session) // Other devices have to sign in again.
    res.json({ ok: true })
  })

  // Two steps: ask for a secret, then prove the app has it by sending a code.
  async function confirmAccount(req: Request) {
    const { sub } = one<{ sub: string | null }>('SELECT google_sub sub FROM users WHERE id = ?', req.user.id)!
    if (!sub) return passwordIsRight(req, parse(input.confirmation, req.body).password)
    const identity = await googleAccount(req, parse(input.googleProof, req.body).credential)
    checkChallenge(identity.nonce)
    challenges.delete(identity.nonce)
    need(identity.sub === sub, 403, 'Elige la cuenta de Google con la que entraste.')
  }
  api.post('/me/2fa/setup', json, async (req, res) => {
    await confirmAccount(req)
    need(!one('SELECT 1 FROM users WHERE id = ? AND totp IS NOT NULL', req.user.id), 409, 'Ya tienes la verificación en dos pasos.')
    const secret = newSecret()
    run('UPDATE users SET totp_pending = ? WHERE id = ?', secret, req.user.id)
    res.json({ secret, uri: `otpauth://totp/useCord:${encodeURIComponent(req.user.name)}?secret=${secret}&issuer=useCord` })
  })
  api.post('/me/2fa/enable', json, (req, res) => {
    const { code } = parse(input.totpCode, req.body)
    const { totp_pending: secret } = one<{ totp_pending: string | null }>('SELECT totp_pending FROM users WHERE id = ?', req.user.id)!
    need(secret, 409, 'Empieza de nuevo la configuración.')
    const step = verify(secret, code, 0)
    need(step !== null, 400, 'El código no coincide. Revisa la hora de tu teléfono.')
    run('UPDATE users SET totp = ?, totp_pending = NULL, totp_used = ? WHERE id = ?', secret, step, req.user.id)
    const codes = Array.from({ length: 8 }, () => randomBytes(5).toString('hex'))
    run('DELETE FROM backup_codes WHERE user_id = ?', req.user.id)
    for (const c of codes) run('INSERT INTO backup_codes VALUES (?,?)', req.user.id, sha(c))
    endSessions(req.user.id, req.user.session)
    membersChanged()
    res.json({ codes }) // Shown once; only their hashes are kept.
  })
  const removeSecondStep = (userId: string) => {
    run('UPDATE users SET totp = NULL, totp_pending = NULL, totp_used = 0 WHERE id = ?', userId)
    run('DELETE FROM backup_codes WHERE user_id = ?', userId)
    membersChanged()
  }
  api.post('/me/2fa/disable', json, async (req, res) => {
    await confirmAccount(req)
    removeSecondStep(req.user.id)
    res.json({ ok: true })
  })

  // What an administrator can do to someone else's account is always written down.
  api.post('/members/:id/reset', admin, (req, res) => {
    const { id } = parse(input.byId, req.params)
    need(id !== req.user.id, 400, 'Cambia tu contraseña desde «Mi cuenta».')
    need(one('SELECT 1 FROM users WHERE id = ? AND disabled = 0', id), 404, 'Esa persona ya no está.')
    const code = randomBytes(24).toString('base64url')
    run('DELETE FROM resets WHERE user_id = ? OR expires < ?', id, Date.now())
    run('INSERT INTO resets VALUES (?,?,?)', sha(code), id, Date.now() + DAY)
    log(req, 'Creó un enlace de recuperación', nameOf('users', id))
    res.status(201).json({ code })
  })
  api.delete('/members/:id/2fa', admin, (req, res) => {
    const { id } = parse(input.byId, req.params)
    removeSecondStep(id)
    log(req, 'Quitó la verificación en dos pasos', nameOf('users', id))
    res.json({ ok: true })
  })
  api.get('/audit', admin, (req, res) => {
    const before = parse(input.logPage, req.query).before ?? Number.MAX_SAFE_INTEGER
    res.json(all<LogEntry>(`SELECT a.id, u.name actor, a.action, a.target, a.created FROM audit a
      JOIN users u ON u.id = a.actor_id WHERE a.id < ? ORDER BY a.id DESC LIMIT 100`, before))
  })

  api.post('/invites', admin, json, (req, res) => {
    const { uses } = parse(input.newInvite, req.body)
    const code = randomBytes(9).toString('base64url')
    run('INSERT INTO invites VALUES (?,?,?,0)', code, uses, Date.now() + 7 * DAY)
    log(req, 'Creó una invitación', `${uses} usos`)
    res.status(201).json({ code, uses })
  })

  const removeFile = async (id: string | null) => {
    if (!id) return
    run('DELETE FROM files WHERE id = ?', id)
    await rm(join(filesDir, id), { force: true })
  }

  const emptySince = new Map<string, number>()
  const deleteChannel = async (id: string) => {
    const files = all<{ id: string }>(`SELECT mf.file_id id FROM message_files mf JOIN messages m ON m.id = mf.message_id WHERE m.channel_id = ?
      UNION ALL SELECT file_id FROM board_images WHERE channel_id = ?`, id, id)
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
    const id = randomUUID()
    run('INSERT INTO channels (id, name, type, created, position, category_id, private, temporary) VALUES (?,?,?,?,?,?,?,?)',
      id, data.name, data.type, Date.now(), nextPosition('channels'), data.categoryId, Number(data.private), Number(data.temporary))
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
    if (changes.roles) setChannelRoles(id, changes.roles)
    run('UPDATE channels SET name = ?, private = ?, max_people = ?, max_screens = ? WHERE id = ?',
      changes.name ?? channel.name, Number(changes.private ?? channel.private),
      changes.maxPeople ?? channel.maxPeople, changes.maxScreens ?? channel.maxScreens, id)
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

  api.post('/categories', admin, json, (req, res) => {
    const { name } = parse(input.named, req.body)
    const id = randomUUID()
    run('INSERT INTO categories VALUES (?,?,?)', id, name, nextPosition('categories'))
    log(req, 'Creó una categoría', name)
    sendLayout()
    res.status(201).json({ id, name })
  })
  api.patch('/categories/:id', admin, json, (req, res) => {
    const { id } = parse(input.byId, req.params)
    need(run('UPDATE categories SET name = ? WHERE id = ?', parse(input.named, req.body).name, id).changes, 404, 'Esa categoría ya no existe.')
    log(req, 'Renombró una categoría', nameOf('categories', id))
    sendLayout()
    res.json({ ok: true })
  })
  api.delete('/categories/:id', admin, (req, res) => {
    const { id } = parse(input.byId, req.params)
    log(req, 'Borró una categoría', nameOf('categories', id))
    run('DELETE FROM categories WHERE id = ?', id) // Its channels stay, without a category.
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
    log(req, 'Creó un equipo', name)
    broadcast({ t: 'roles', roles: roles() })
    res.status(201).json({ id, name })
  })
  api.patch('/roles/:id', admin, json, (req, res) => {
    const { id } = parse(input.byId, req.params)
    const { name } = parse(input.named, req.body)
    roleName(name, id)
    need(run('UPDATE roles SET name = ? WHERE id = ?', name, id).changes, 404, 'Ese equipo ya no existe.')
    log(req, 'Renombró un equipo', name)
    broadcast({ t: 'roles', roles: roles() })
    res.json({ ok: true })
  })
  api.delete('/roles/:id', admin, async (req, res) => {
    const { id } = parse(input.byId, req.params)
    log(req, 'Borró un equipo', nameOf('roles', id))
    run('DELETE FROM roles WHERE id = ?', id)
    broadcast({ t: 'roles', roles: roles() })
    broadcast({ t: 'members', members: members() })
    await accessChanged()
    res.json({ ok: true })
  })
  api.put('/members/:id/roles', admin, json, async (req, res) => {
    const { id } = parse(input.byId, req.params)
    const { roles: ids, positions: chosen = {} } = parse(input.memberRoles, req.body)
    need(one('SELECT 1 FROM users WHERE id = ? AND disabled = 0', id), 404, 'Esa persona ya no está.')
    for (const role of ids) need(one('SELECT 1 FROM roles WHERE id = ?', role), 400, 'Ese equipo ya no existe.')
    for (const position of Object.values(chosen)) need(!position || one('SELECT 1 FROM positions WHERE id = ?', position), 400, 'Ese rol ya no existe.')
    const before = new Map(all<{ role: string; position: string | null }>('SELECT role_id role, position_id position FROM user_roles WHERE user_id = ?', id)
      .map((r) => [r.role, r.position]))
    run('DELETE FROM user_roles WHERE user_id = ?', id)
    const teams = [...new Set(ids)].map((team) => ({ team, position: chosen[team] !== undefined ? chosen[team] : before.get(team) ?? null }))
    for (const t of teams) run('INSERT INTO user_roles (user_id, role_id, position_id) VALUES (?,?,?)', id, t.team, t.position)
    const summary = teams.map((t) => nameOf('roles', t.team) + (t.position ? ` (${nameOf('positions', t.position)})` : '')).join(', ')
    log(req, 'Cambió los equipos de una persona', `${nameOf('users', id)}: ${summary || 'ninguno'}`)
    broadcast({ t: 'members', members: members() })
    await accessChanged()
    res.json({ ok: true })
  })

  // A leader adds people to their team and takes them out. Roles are given by administrators only.
  const teamMember = (req: Request) => {
    const { id: team, user } = parse(input.participant, req.params)
    need(req.user.admin || teamsLedBy(req.user.id).includes(team), 403, 'No llevas ese equipo.')
    need(one('SELECT 1 FROM roles WHERE id = ?', team), 404, 'Ese equipo ya no existe.')
    need(one('SELECT 1 FROM users WHERE id = ? AND disabled = 0', user), 404, 'Esa persona ya no está.')
    return { team, user }
  }
  const teamChanged = async (req: Request, action: string, team: string, user: string) => {
    log(req, action, `${nameOf('users', user)}: ${nameOf('roles', team)}`)
    membersChanged()
    await accessChanged()
  }
  api.put('/roles/:id/members/:user', async (req, res) => {
    const { team, user } = teamMember(req)
    if (run('INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?,?)', user, team).changes) await teamChanged(req, 'Añadió a un equipo', team, user)
    res.json({ ok: true })
  })
  api.delete('/roles/:id/members/:user', async (req, res) => {
    const { team, user } = teamMember(req)
    need(req.user.admin || !one('SELECT 1 FROM user_roles ur JOIN positions p ON p.id = ur.position_id WHERE ur.user_id = ? AND ur.role_id = ? AND p.manages = 1', user, team),
      403, 'Solo un administrador puede quitar a quien lleva el equipo.')
    if (run('DELETE FROM user_roles WHERE user_id = ? AND role_id = ?', user, team).changes) await teamChanged(req, 'Quitó de un equipo', team, user)
    res.json({ ok: true })
  })

  const positionName = (name: string, except = '') =>
    need(!one('SELECT 1 FROM positions WHERE name = ? AND id != ?', name, except), 409, 'Ya hay un rol con ese nombre.')
  /** A role's powers change what people see they can do. */
  const positionsChanged = () => {
    broadcast({ t: 'positions', positions: positions() })
    membersChanged()
    sendLayout()
  }
  api.post('/positions', admin, json, (req, res) => {
    const { name, manages } = parse(input.newPosition, req.body)
    positionName(name)
    const id = randomUUID()
    run('INSERT INTO positions VALUES (?,?,?)', id, name, Number(manages))
    log(req, 'Creó un rol', manages ? `${name} (gestiona el equipo)` : name)
    positionsChanged()
    res.status(201).json({ id, name, manages: Number(manages) })
  })
  api.patch('/positions/:id', admin, json, (req, res) => {
    const { id } = parse(input.byId, req.params)
    const changes = parse(input.positionChanges, req.body)
    const old = one<Position>('SELECT * FROM positions WHERE id = ?', id)
    need(old, 404, 'Ese rol ya no existe.')
    if (changes.name) positionName(changes.name, id)
    const next = { name: changes.name ?? old.name, manages: Number(changes.manages ?? old.manages) }
    run('UPDATE positions SET name = ?, manages = ? WHERE id = ?', next.name, next.manages, id)
    log(req, 'Editó un rol', `${next.name}${next.manages ? ' (gestiona el equipo)' : ''}`)
    positionsChanged()
    res.json({ ok: true })
  })
  api.delete('/positions/:id', admin, (req, res) => {
    const { id } = parse(input.byId, req.params)
    log(req, 'Borró un rol', nameOf('positions', id))
    run('DELETE FROM positions WHERE id = ?', id)
    positionsChanged()
    res.json({ ok: true })
  })

  api.delete('/members/:id', admin, async (req, res) => {
    const { id } = parse(input.byId, req.params)
    need(id !== req.user.id, 400, 'No puedes expulsarte a ti mismo.')
    run('UPDATE users SET disabled = 1 WHERE id = ?', id)
    run('DELETE FROM sessions WHERE user_id = ?', id)
    for (const ws of clients()) if (ws.userId === id) ws.close(4001)
    log(req, 'Expulsó a una persona', nameOf('users', id))
    await enforceRooms() // A disabled account sees no channel.
    broadcast({ t: 'members', members: members() })
    sendLayout() // Their groups lose a name.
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
  const reachable = (userId: string, channelId: string) => {
    const channel = visible(userId, channelId) as Channel & { grouped: number } // Voice rooms have their own chat too.
    if (channel.direct && !channel.grouped) {
      need(one('SELECT 1 FROM channel_members m JOIN users u ON u.id = m.user_id WHERE m.channel_id = ? AND u.id != ? AND u.disabled = 0',
        channelId, userId), 409, 'Esa persona ya no está en el equipo.')
    }
  }
  /** Sends a message just saved to everyone who sees its channel. */
  const announce = (id: number | bigint) => {
    const message = messageById(id)
    broadcast({ t: 'message', message }, message.channelId)
    pushMessage(message)
    return message
  }
  const publish = (res: Response, id: number | bigint) => { res.status(201).json(announce(id)) }
  const attach = (message: number | bigint, fileIds: string[]) =>
    fileIds.forEach((id, at) => run('INSERT INTO message_files VALUES (?,?,?)', message, id, at))
  const filesOf = (message: number) =>
    all<{ id: string }>('SELECT file_id id FROM message_files WHERE message_id = ? ORDER BY position', message).map((f) => f.id)
  api.post('/channels/:id/messages', messageJson, (req, res) => {
    const channel = parse(input.byId, req.params).id
    const { text, fileIds, replyTo = null } = parse(input.newMessage, req.body)
    reachable(req.user.id, channel)
    for (const fileId of fileIds) {
      need(one('SELECT 1 FROM files WHERE id = ? AND user_id = ?', fileId, req.user.id) &&
        !one('SELECT 1 FROM message_files WHERE file_id = ?', fileId), 400, 'Archivo no válido.')
    }
    // Quoting a message of another channel would show its text here.
    if (replyTo) need(one('SELECT 1 FROM messages WHERE id = ? AND channel_id = ?', replyTo, channel), 400, 'El mensaje al que respondes ya no existe.')
    const { lastInsertRowid } = together(() => {
      const added = run('INSERT INTO messages (channel_id, user_id, text, created, reply_to) VALUES (?,?,?,?,?)',
        channel, req.user.id, text, Date.now(), replyTo)
      attach(added.lastInsertRowid, fileIds)
      return added
    })
    saveMentions(lastInsertRowid, channel, req.user.id, text)
    publish(res, lastInsertRowid)
  })

  interface Stored { id: number; user_id: string; text: string; channel_id: string; pinned: number | null; forwarded_from: string | null }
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
  api.patch('/messages/:id', messageJson, (req, res) => {
    const m = seenMessage(req)
    const { text } = parse(input.editMessage, req.body)
    need(m.user_id === req.user.id, 403, 'Solo puedes editar tus mensajes.')
    need(!m.forwarded_from, 403, 'Un mensaje reenviado no se puede editar.') // It says someone else wrote it.
    need(text || filesOf(m.id).length, 400, 'El mensaje está vacío.')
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
    if (m.user_id !== req.user.id) log(req, 'Borró un mensaje de otra persona', `${nameOf('users', m.user_id)} en ${nameOf('channels', m.channel_id)}`)
    const replies = all<Stored>('SELECT * FROM messages WHERE reply_to = ?', m.id)
    const files = filesOf(m.id)
    run('DELETE FROM messages WHERE id = ?', m.id)
    for (const file of files) await removeFile(file)
    broadcast({ t: 'message-deleted', id: m.id, channelId: m.channel_id }, m.channel_id)
    for (const r of replies) updated(r)
    res.json({ ok: true })
  })
  // A copy of the text and the files, so it stays when the original goes. Nobody is mentioned again.
  api.post('/messages/:id/forward', json, (req, res) => {
    const m = seenMessage(req)
    const { to } = parse(input.forward, req.body)
    reachable(req.user.id, to)
    // Each message owns its files, and a link takes no more disk.
    const copies = filesOf(m.id).map((from) => ({ from, id: randomUUID() }))
    for (const { from, id } of copies) linkSync(join(filesDir, from), join(filesDir, id))
    const { lastInsertRowid } = together(() => {
      for (const { from, id } of copies) run('INSERT INTO files SELECT ?, ?, name, mime, size FROM files WHERE id = ?', id, req.user.id, from)
      const added = run('INSERT INTO messages (channel_id, user_id, text, created, forwarded_from) VALUES (?,?,?,?,?)',
        to, req.user.id, m.text, Date.now(), m.forwarded_from ?? m.user_id)
      attach(added.lastInsertRowid, copies.map((c) => c.id))
      return added
    })
    publish(res, lastInsertRowid)
  })
  api.post('/messages/:id/reactions', json, (req, res) => {
    const m = seenMessage(req)
    const { emoji, super: big } = parse(input.reaction, req.body)
    // The same again takes it back; the other kind replaces it.
    if (!run('DELETE FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ? AND super = ?', m.id, req.user.id, emoji, +big).changes) {
      const others = one<{ n: number }>('SELECT count(DISTINCT emoji) n FROM reactions WHERE message_id = ? AND emoji <> ?', m.id, emoji)!.n
      const there = one('SELECT 1 FROM reactions WHERE message_id = ? AND emoji = ?', m.id, emoji)
      need(there || others < input.MAX_REACTIONS, 409, `Un mensaje admite hasta ${input.MAX_REACTIONS} emojis distintos.`)
      run(`INSERT INTO reactions (message_id, user_id, emoji, super) VALUES (?,?,?,?)
        ON CONFLICT (message_id, user_id, emoji) DO UPDATE SET super = excluded.super`, m.id, req.user.id, emoji, +big)
    }
    res.json(updated(m))
  })
  api.get('/channels/:id/pins', (req, res) => {
    const { id } = visible(req.user.id, parse(input.byId, req.params).id)
    res.json(complete(all<Message>(`${MESSAGE} WHERE m.channel_id = ? AND m.pinned IS NOT NULL ORDER BY m.pinned DESC, m.id DESC`, id)))
  })
  /** The message, if this person can pin and unpin it: either of the two in a private conversation, and whoever manages the channel elsewhere. */
  const pinnable = (req: Request) => {
    const m = seenMessage(req)
    const channel = visible(req.user.id, m.channel_id)
    need(channel.direct || canManage(req.user.id, channel), 403, 'No puedes fijar mensajes en este canal.')
    const note = (action: string) => { if (!channel.direct) log(req, action, `${nameOf('users', m.user_id)} en ${channel.name}`) }
    return { m, note }
  }
  api.put('/messages/:id/pin', (req, res) => {
    const { m, note } = pinnable(req)
    if (m.pinned) return void res.json(messageById(m.id)) // Someone else got there first.
    const { n } = one<{ n: number }>('SELECT count(*) n FROM messages WHERE channel_id = ? AND pinned IS NOT NULL', m.channel_id)!
    need(n < input.MAX_PINS, 409, `Solo se pueden fijar ${input.MAX_PINS} mensajes. Desfija alguno antes.`)
    run('UPDATE messages SET pinned = ?, pinned_by = ? WHERE id = ?', Date.now(), req.user.id, m.id)
    note('Fijó un mensaje')
    res.json(updated(m))
  })
  api.delete('/messages/:id/pin', (req, res) => {
    const { m, note } = pinnable(req)
    if (!m.pinned) return void res.json(messageById(m.id))
    run('UPDATE messages SET pinned = NULL, pinned_by = NULL WHERE id = ?', m.id)
    note('Desfijó un mensaje')
    res.json(updated(m))
  })
  api.post('/channels/:id/read', json, (req, res) => {
    const channel = visible(req.user.id, parse(input.byId, req.params).id)
    run(`INSERT INTO reads VALUES (?,?,?) ON CONFLICT (user_id, channel_id) DO UPDATE SET last_id = max(last_id, excluded.last_id)`,
      req.user.id, channel.id, parse(input.read, req.body).id)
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
  api.get('/search', (req, res) => {
    const { q } = parse(input.search, req.query)
    res.json(complete(all<Message>(`${MESSAGE} JOIN channels c ON c.id = m.channel_id
      WHERE ${SEES} AND (instr(fold(m.text), fold(?)) OR EXISTS (SELECT 1 FROM message_files JOIN files f ON f.id = file_id
        WHERE message_id = m.id AND instr(fold(f.name), fold(?)))) ORDER BY m.id DESC LIMIT 50`, req.user.id, q, q)))
  })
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
      `SELECT f.*, m.channel_id channel FROM files f LEFT JOIN message_files mf ON mf.file_id = f.id
      LEFT JOIN messages m ON m.id = mf.message_id WHERE f.id = ?`, parse(input.byId, req.params).id)
    // Sent files follow their channel; one not sent yet belongs to whoever uploaded it.
    need(f && (f.channel ? channelFor(req.user.id, f.channel) : f.user_id === req.user.id), 404, 'Ese archivo ya no existe.')
    const inline = INLINE.has(f.mime) // Anything else (HTML, SVG…) could run scripts on our origin.
    res.attachment(f.name)
    if (inline) res.set('Content-Disposition', 'inline')
    res.type(inline ? f.mime : 'application/octet-stream')
    res.set('Cache-Control', 'private, max-age=86400')
    res.sendFile(f.id, { root: filesDir, dotfiles: 'deny' })
  })

  // ---- whiteboards. Whoever sees the channel draws on its board. ----
  /** What was deleted stays a day, so that a window that was offline finds out; then its images go too. */
  const tidyBoard = async (channelId: string) => {
    const old = Date.now() - DAY
    run('DELETE FROM board_elements WHERE channel_id = ? AND deleted = 1 AND updated < ?', channelId, old)
    const unused = all<{ file: string }>(`DELETE FROM board_images WHERE channel_id = ? AND created < ? AND NOT EXISTS
      (SELECT 1 FROM board_elements e WHERE e.channel_id = board_images.channel_id AND e.image = board_images.id) RETURNING file_id file`, channelId, old)
    for (const { file } of unused) await removeFile(file)
  }
  api.get('/channels/:id/board', async (req, res) => {
    const { id } = visible(req.user.id, parse(input.byId, req.params).id)
    await tidyBoard(id)
    const board: Board = {
      elements: all<{ data: string }>('SELECT data FROM board_elements WHERE channel_id = ?', id).map((e) => JSON.parse(e.data)),
      images: all<{ id: string }>('SELECT id FROM board_images WHERE channel_id = ?', id).map((i) => i.id),
    }
    res.json(board)
  })
  /** Saves the elements that changed. Answers with the ones that someone else had already changed more. */
  api.post('/channels/:id/board', express.json({ limit: '4mb' }), (req, res) => {
    const { id } = visible(req.user.id, parse(input.byId, req.params).id)
    const { elements } = parse(input.boardChanges, req.body)
    const saved: BoardElement[] = [], newer: BoardElement[] = []
    const total = () => one<{ n: number; size: number }>('SELECT count(*) n, coalesce(sum(length(data)), 0) size FROM board_elements WHERE channel_id = ? AND deleted = 0', id)!
    together(() => {
      const before = total()
      for (const e of elements) {
        const old = one<{ version: number; versionNonce: number; data: string }>(
          'SELECT version, nonce versionNonce, data FROM board_elements WHERE channel_id = ? AND id = ?', id, e.id)
        if (old && !input.replaces(e, old)) {
          if (input.replaces(old, e)) newer.push(JSON.parse(old.data))
          continue
        }
        run('INSERT OR REPLACE INTO board_elements VALUES (?,?,?,?,?,?,?,?)',
          id, e.id, e.version, e.versionNonce, Number(e.isDeleted), e.fileId ?? null, JSON.stringify(e), Date.now())
        saved.push(e)
      }
      const after = total() // A full board can still be emptied.
      need(after.n <= input.MAX_BOARD_ELEMENTS || after.n <= before.n, 413, `La pizarra admite hasta ${input.MAX_BOARD_ELEMENTS} elementos. Borra algo para seguir.`)
      need(after.size <= input.MAX_BOARD_MB * 1048576 || after.size <= before.size, 413, 'La pizarra está llena. Borra algo para seguir.')
    })
    if (saved.length) toBoard(id, { t: 'board', channelId: id, elements: saved })
    res.json({ newer })
  })
  api.put('/channels/:id/board/images/:image', express.raw({ type: () => true, limit: input.MAX_BOARD_IMAGE_MB * 1048576 }), async (req, res) => {
    const { id, image } = parse(input.boardImage, req.params)
    visible(req.user.id, id)
    const mime = Buffer.isBuffer(req.body) && (imageType(req.body) ?? (isGif(req.body) ? 'image/gif' : null))
    need(mime, 400, 'La imagen tiene que ser PNG, JPEG, WebP o GIF.')
    const there = () => one('SELECT 1 FROM board_images WHERE channel_id = ? AND id = ?', id, image)
    if (there()) return void res.json({ ok: true }) // An image never changes: its name comes from its contents.
    const file = randomUUID()
    await writeFile(join(filesDir, file), req.body)
    try {
      visible(req.user.id, id) // While it was being written the channel could go, or fill up.
      if (there()) return void res.json({ ok: true })
      need(one<{ n: number }>('SELECT count(*) n FROM board_images WHERE channel_id = ?', id)!.n < input.MAX_BOARD_IMAGES, 413, `La pizarra admite hasta ${input.MAX_BOARD_IMAGES} imágenes.`)
      together(() => {
        run('INSERT INTO files VALUES (?,?,?,?,?)', file, req.user.id, 'pizarra', mime, req.body.length)
        run('INSERT INTO board_images VALUES (?,?,?,?)', id, image, file, Date.now())
      })
      res.status(201).json({ ok: true })
    } finally {
      if (!one('SELECT 1 FROM files WHERE id = ?', file)) await rm(join(filesDir, file), { force: true })
    }
  })
  api.get('/channels/:id/board/images/:image', (req, res) => {
    const { id, image } = parse(input.boardImage, req.params)
    visible(req.user.id, id)
    const f = one<{ id: string; mime: string }>('SELECT f.id, f.mime FROM board_images b JOIN files f ON f.id = b.file_id WHERE b.channel_id = ? AND b.id = ?', id, image)
    need(f, 404, 'Esa imagen ya no existe.')
    res.type(f.mime)
    res.set('Cache-Control', 'private, max-age=86400')
    res.sendFile(f.id, { root: filesDir, dotfiles: 'deny' })
  })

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
    const channel = room(req.user.id, id)
    const inside = [...clients()].filter((ws) => ws.readyState === 1 && ws.voice === channel.id)
    need(inside.some((ws) => ws.userId === req.user.id && !ws.deaf), 403, 'Para usar el panel, entra en la sala con el sonido activado.')
    const found = sound in input.BOARD ? input.BOARD[sound as input.BoardId] : one<{ emoji: string }>('SELECT emoji FROM sounds WHERE id = ?', sound)
    need(found, 404, 'Ese sonido ya no existe.')
    need(Date.now() - (lastSound.get(req.user.id) ?? 0) >= soundGapMs, 429, 'Espera un segundo entre un sonido y otro.')
    lastSound.set(req.user.id, Date.now())
    for (const ws of inside) send(ws, { t: 'sound', channelId: channel.id, userId: req.user.id, id: sound, emoji: found.emoji })
    res.json({ ok: true })
  })

  transcripts.routes(api, json, (userId, id) => room(userId, id).id)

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
    need(canManage(req.user.id, channel) && (req.user.admin || !isAdmin(user)), 403, 'No puedes moderar a esa persona en esta sala.')
    const target = (await participants(id)).find((p) => p.identity === user)
    need(target, 404, 'Esa persona ya no está en la sala.')
    return { channel, target }
  }
  const tell = (userId: string, event: ServerEvent) => { for (const ws of clients()) if (ws.userId === userId) send(ws, event) }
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

  api.use((_req, _res, next) => next(new HttpError(404, 'No existe.')))
  app.use(TINYASR_PATH, express.static(transcriptionDir, { index: false }), (_req, res) => { res.sendStatus(404) })
  const dist = resolve(import.meta.dirname, '../dist')
  if (existsSync(dist)) {
    app.use(express.static(dist))
    app.use((req: Request, res: Response, next: express.NextFunction) => (req.method === 'GET' ? res.sendFile('index.html', { root: dist }) : next()))
  }
  const failed: ErrorRequestHandler = (err: Error & { status?: number }, _req, res, next) => {
    if (res.headersSent) return next(err)
    const status = err.status ?? 500
    if (status >= 500) console.error(err)
    res.status(status).json({ error: status >= 500 ? 'Error del servidor.' : err.message, ...(err instanceof HttpError && err.extra) })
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
      const ws = Object.assign(socket, { userId: user.id, session: user.session, voice: null as string | null, muted: false, deaf: false, camera: false, alive: true, key: randomUUID(), board: null as string | null, visible: false })
      ws.on('pong', () => { ws.alive = true })
      ws.on('error', () => ws.terminate())
      ws.on('close', () => { openBoard(ws, null); sendPresence() })
      ws.on('message', (raw) => {
        let data: unknown
        try { data = JSON.parse(String(raw)) } catch { return }
        const event = input.clientEvent.safeParse(data)
        if (!event.success) return
        if (event.data.t === 'visible') { ws.visible = event.data.visible; return }
        if (event.data.t === 'board') return openBoard(ws, event.data.channelId)
        if (event.data.t === 'typing') {
          const { channelId, typing } = event.data
          if (!channelFor(ws.userId, channelId)) return
          // Only to the others who can see it: not to your own other devices.
          for (const other of clients()) if (other.userId !== ws.userId && channelFor(other.userId, channelId)) send(other, { t: 'typing', channelId, userId: ws.userId, typing })
          return
        }
        if (event.data.t === 'pointer') {
          if (ws.board && channelFor(ws.userId, ws.board)) toBoard(ws.board, { ...event.data, channelId: ws.board, key: ws.key, userId: ws.userId }, ws)
          return
        }
        const { channelId } = event.data
        const ok = channelId && callable(ws.userId, channelId)
        ws.voice = ok ? channelId : null
        ws.muted = !!ok && event.data.muted
        ws.deaf = !!ok && event.data.deaf
        ws.camera = !!ok && event.data.camera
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
      transcripts.watch()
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
    transcripts.close()
    for (const ws of clients()) ws.terminate()
    server.closeAllConnections()
    await new Promise<unknown>((done) => server.close(done))
    push.close()
    db.close()
  }
  return { server, firstInvite, close }
}
