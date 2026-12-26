import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { createWriteStream, existsSync, mkdirSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { createServer, type IncomingMessage } from 'node:http'
import { join, resolve } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import express, { type ErrorRequestHandler, type Request, type RequestHandler, type Response } from 'express'
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk'
import { WebSocket, WebSocketServer } from 'ws'
import { z } from 'zod'
import * as input from '../shared/schema.ts'
import type { Channel, Message, Presence, ServerEvent, User } from '../shared/schema.ts'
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
}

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
  const { dataDir, livekit, maxUpload = 200 * 1024 * 1024, secureCookie = false, trustProxy = false } = options
  const filesDir = resolve(dataDir, 'files')
  mkdirSync(filesDir, { recursive: true })
  const db = openDb(join(dataDir, 'usecord.db'))
  const rooms = new RoomServiceClient(livekit.internalUrl, livekit.key, livekit.secret)
  const dummyHash = await hashPassword(randomUUID())

  const { one, all, run } = db

  if (!one('SELECT 1 FROM channels')) {
    run('INSERT INTO channels VALUES (?,?,?,?)', randomUUID(), 'general', 'text', Date.now())
    run('INSERT INTO channels VALUES (?,?,?,?)', randomUUID(), 'Sala principal', 'voice', Date.now() + 1)
  }
  // The first account needs an invite too, so a fresh public server can't be claimed by a stranger.
  let firstInvite: string | null = null
  if (!one('SELECT 1 FROM users')) {
    run('DELETE FROM invites WHERE admin = 1')
    firstInvite = randomBytes(9).toString('base64url')
    run('INSERT INTO invites VALUES (?,1,?,1)', firstInvite, Date.now() + 7 * DAY)
  }

  const channels = () => all<Channel>('SELECT id, name, type FROM channels ORDER BY created')
  const members = () => all<User>('SELECT id, name, admin FROM users WHERE disabled = 0 ORDER BY name')
  const MESSAGE = `SELECT m.id, m.channel_id channelId, m.user_id userId, u.name author, m.text, m.created,
    f.id fileId, f.name fileName, f.mime fileMime, f.size fileSize
    FROM messages m JOIN users u ON u.id = m.user_id LEFT JOIN files f ON f.id = m.file_id`

  // ---- realtime ----
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 })
  const clients = () => wss.clients as Set<Client>
  const broadcast = (event: ServerEvent) => {
    const data = JSON.stringify(event)
    for (const ws of clients()) if (ws.readyState === WebSocket.OPEN) ws.send(data)
  }
  const presence = (): Presence => {
    const online = new Set<string>(), voice: Record<string, string> = {}
    for (const ws of clients()) {
      if (ws.readyState !== 1) continue
      online.add(ws.userId)
      if (ws.voice) voice[ws.userId] = ws.voice
    }
    return { t: 'presence', online: [...online], voice }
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
    res.json({ user: { id, name, admin }, channels: channels(), members: members(), maxUpload })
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

  api.post('/channels', admin, json, (req, res) => {
    const { name, type } = parse(input.newChannel, req.body)
    const channel = { id: randomUUID(), name, type }
    run('INSERT INTO channels VALUES (?,?,?,?)', channel.id, name, type, Date.now())
    broadcast({ t: 'channels', channels: channels() })
    res.status(201).json(channel)
  })
  api.delete('/channels/:id', admin, async (req, res) => {
    const { id } = parse(input.byId, req.params)
    const files = all<{ id: string }>('SELECT file_id id FROM messages WHERE channel_id = ? AND file_id IS NOT NULL', id)
    run('DELETE FROM channels WHERE id = ?', id)
    broadcast({ t: 'channels', channels: channels() })
    for (const f of files) await removeFile(f.id)
    await rooms.deleteRoom(id).catch(() => {}) // Nobody was in it.
    res.json({ ok: true })
  })

  api.delete('/members/:id', admin, async (req, res) => {
    const { id } = parse(input.byId, req.params)
    need(id !== req.user.id, 400, 'No puedes expulsarte a ti mismo.')
    run('UPDATE users SET disabled = 1 WHERE id = ?', id)
    run('DELETE FROM sessions WHERE user_id = ?', id)
    for (const ws of clients()) if (ws.userId === id) ws.close(4001)
    for (const c of channels()) {
      if (c.type === 'voice') await rooms.removeParticipant(c.id, id).catch(() => {}) // Not in this room.
    }
    broadcast({ t: 'members', members: members() })
    res.json({ ok: true })
  })

  api.get('/channels/:id/messages', (req, res) => {
    const { id } = parse(input.byId, req.params)
    const before = parse(input.history, req.query).before ?? Number.MAX_SAFE_INTEGER
    res.json(all<Message>(`${MESSAGE} WHERE m.channel_id = ? AND m.id < ? ORDER BY m.id DESC LIMIT 50`, id, before).reverse())
  })
  api.post('/channels/:id/messages', json, (req, res) => {
    const channel = parse(input.byId, req.params).id
    const { text, fileId = null } = parse(input.newMessage, req.body)
    need(one("SELECT 1 FROM channels WHERE id = ? AND type = 'text'", channel), 404, 'Ese canal ya no existe.')
    if (fileId) {
      need(one('SELECT 1 FROM files WHERE id = ? AND user_id = ?', fileId, req.user.id) &&
        !one('SELECT 1 FROM messages WHERE file_id = ?', fileId), 400, 'Archivo no válido.')
    }
    const { lastInsertRowid } = run('INSERT INTO messages (channel_id, user_id, text, file_id, created) VALUES (?,?,?,?,?)',
      channel, req.user.id, text, fileId, Date.now())
    const message = one<Message>(`${MESSAGE} WHERE m.id = ?`, lastInsertRowid)!
    broadcast({ t: 'message', message })
    res.status(201).json(message)
  })
  api.delete('/messages/:id', async (req, res) => {
    const { id } = parse(input.byMessage, req.params)
    const m = one<{ id: number; user_id: string; file_id: string | null; channel_id: string }>('SELECT * FROM messages WHERE id = ?', id)
    need(m, 404, 'Ese mensaje ya no existe.')
    need(m.user_id === req.user.id || req.user.admin, 403, 'No puedes borrar ese mensaje.')
    run('DELETE FROM messages WHERE id = ?', m.id)
    await removeFile(m.file_id)
    broadcast({ t: 'message-deleted', id: m.id, channelId: m.channel_id })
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
    const f = one<{ id: string; name: string; mime: string }>('SELECT * FROM files WHERE id = ?', parse(input.byId, req.params).id)
    need(f, 404, 'Ese archivo ya no existe.')
    const inline = INLINE.has(f.mime) // Anything else (HTML, SVG…) could run scripts on our origin.
    res.attachment(f.name)
    if (inline) res.set('Content-Disposition', 'inline')
    res.type(inline ? f.mime : 'application/octet-stream')
    res.set('Cache-Control', 'private, max-age=86400')
    res.sendFile(f.id, { root: filesDir, dotfiles: 'deny' })
  })

  api.post('/voice/:id/token', async (req, res) => {
    const room = parse(input.byId, req.params).id
    need(one("SELECT 1 FROM channels WHERE id = ? AND type = 'voice'", room), 404, 'Ese canal ya no existe.')
    const token = new AccessToken(livekit.key, livekit.secret, { identity: req.user.id, name: req.user.name, ttl: '10m' })
    token.addGrant({ roomJoin: true, room, canPublish: true, canSubscribe: true, canPublishData: false })
    res.json({ url: livekit.url, token: await token.toJwt() })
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
      ws.on('close', () => broadcast(presence()))
      ws.on('message', (raw) => {
        let data: unknown
        try { data = JSON.parse(String(raw)) } catch { return }
        const event = input.clientEvent.safeParse(data)
        if (!event.success) return
        const { channelId } = event.data
        const ok = channelId && one("SELECT 1 FROM channels WHERE id = ? AND type = 'voice'", channelId)
        ws.voice = ok ? channelId : null
        broadcast(presence())
      })
      broadcast(presence())
    })
  })
  const heartbeat = setInterval(() => {
    for (const ws of clients()) {
      if (!ws.alive) { ws.terminate(); continue }
      ws.alive = false
      ws.ping()
    }
  }, 30_000)

  const close = async () => {
    clearInterval(heartbeat)
    for (const ws of clients()) ws.terminate()
    server.closeAllConnections()
    await new Promise<unknown>((done) => server.close(done))
    db.close()
  }
  return { server, firstInvite, close }
}
