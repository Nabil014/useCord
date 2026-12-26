import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { createWriteStream, existsSync, mkdirSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import express from 'express'
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk'
import { WebSocketServer } from 'ws'
import { openDb } from './db.js'

const derive = promisify(scrypt)
const DAY = 86_400_000
const SESSION_MS = 30 * DAY
const INLINE = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'video/mp4', 'video/webm'])
const sha = (s) => createHash('sha256').update(s).digest('hex')

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status }
}
const need = (ok, status, message) => { if (!ok) throw new HttpError(status, message) }

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  return `${salt}:${(await derive(password, salt, 64)).toString('hex')}`
}
async function checkPassword(password, stored) {
  const [salt, hash] = stored.split(':')
  return timingSafeEqual(Buffer.from(hash, 'hex'), await derive(password, salt, 64))
}

export async function createApp(options) {
  const { dataDir, livekit, maxUpload = 200 * 1024 * 1024, secureCookie = false, trustProxy = false } = options
  const filesDir = resolve(dataDir, 'files')
  mkdirSync(filesDir, { recursive: true })
  const db = openDb(join(dataDir, 'usecord.db'))
  const rooms = new RoomServiceClient(livekit.internalUrl, livekit.key, livekit.secret)
  const dummyHash = await hashPassword(randomUUID())

  const one = (sql, ...args) => db.prepare(sql).get(...args)
  const all = (sql, ...args) => db.prepare(sql).all(...args)
  const run = (sql, ...args) => db.prepare(sql).run(...args)

  if (!one('SELECT 1 FROM channels')) {
    run('INSERT INTO channels VALUES (?,?,?,?)', randomUUID(), 'general', 'text', Date.now())
    run('INSERT INTO channels VALUES (?,?,?,?)', randomUUID(), 'Sala principal', 'voice', Date.now() + 1)
  }
  // The first account needs an invite too, so a fresh public server can't be claimed by a stranger.
  let firstInvite = null
  if (!one('SELECT 1 FROM users')) {
    run('DELETE FROM invites WHERE admin = 1')
    firstInvite = randomBytes(9).toString('base64url')
    run('INSERT INTO invites VALUES (?,1,?,1)', firstInvite, Date.now() + 7 * DAY)
  }

  const channels = () => all('SELECT id, name, type FROM channels ORDER BY created')
  const members = () => all('SELECT id, name, admin FROM users WHERE disabled = 0 ORDER BY name')
  const MESSAGE = `SELECT m.id, m.channel_id channelId, m.user_id userId, u.name author, m.text, m.created,
    f.id fileId, f.name fileName, f.mime fileMime, f.size fileSize
    FROM messages m JOIN users u ON u.id = m.user_id LEFT JOIN files f ON f.id = m.file_id`

  // ---- realtime ----
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 })
  const broadcast = (event) => {
    const data = JSON.stringify(event)
    for (const ws of wss.clients) if (ws.readyState === 1) ws.send(data)
  }
  const presence = () => {
    const online = new Set(), voice = {}
    for (const ws of wss.clients) {
      if (ws.readyState !== 1) continue
      online.add(ws.userId)
      if (ws.voice) voice[ws.userId] = ws.voice
    }
    return { t: 'presence', online: [...online], voice }
  }

  // ---- sessions ----
  const userFrom = (req) => {
    const token = /(?:^|;\s*)sid=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1]
    if (!token) return null
    const user = one(`SELECT u.id, u.name, u.admin FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.hash = ? AND s.expires > ? AND u.disabled = 0`, sha(token), Date.now())
    return user ? { ...user, session: sha(token) } : null
  }
  const cookie = { httpOnly: true, sameSite: 'lax', secure: secureCookie, path: '/' }
  const startSession = (res, userId) => {
    const token = randomBytes(32).toString('base64url')
    run('DELETE FROM sessions WHERE expires < ?', Date.now())
    run('INSERT INTO sessions VALUES (?,?,?)', sha(token), userId, Date.now() + SESSION_MS)
    res.cookie('sid', token, { ...cookie, maxAge: SESSION_MS })
  }

  const attempts = new Map()
  const limit = (req, _res, next) => {
    const now = Date.now()
    if (attempts.size > 10_000) attempts.clear()
    const recent = (attempts.get(req.ip) ?? []).filter((t) => t > now - 600_000)
    need(recent.length < 20, 429, 'Demasiados intentos. Espera unos minutos.')
    attempts.set(req.ip, [...recent, now])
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

  const credentials = (body) => {
    const name = String(body?.name ?? '').trim(), password = String(body?.password ?? '')
    need(/^[\p{L}\p{N}_. -]{2,32}$/u.test(name), 400, 'El nombre debe tener entre 2 y 32 letras o números.')
    need(password.length >= 8 && password.length <= 200, 400, 'La contraseña debe tener al menos 8 caracteres.')
    return { name, password }
  }

  api.post('/register', limit, json, async (req, res) => {
    const { name, password } = credentials(req.body)
    const hash = await hashPassword(password)
    const code = String(req.body.invite ?? '').trim()
    const invite = one('SELECT * FROM invites WHERE code = ? AND uses_left > 0 AND expires > ?', code, Date.now())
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
    const user = one('SELECT * FROM users WHERE name = ? AND disabled = 0', String(req.body?.name ?? '').trim())
    const ok = await checkPassword(String(req.body?.password ?? '').slice(0, 200), user?.password ?? dummyHash)
    need(user && ok, 401, 'Nombre o contraseña incorrectos.')
    startSession(res, user.id)
    res.json({ ok: true })
  })

  // Everything below needs an account.
  api.use((req, _res, next) => {
    req.user = userFrom(req)
    need(req.user, 401, 'Inicia sesión.')
    next()
  })
  const admin = (req, _res, next) => { need(req.user.admin, 403, 'Solo para administradores.'); next() }

  api.post('/logout', (req, res) => {
    run('DELETE FROM sessions WHERE hash = ?', req.user.session)
    for (const ws of wss.clients) if (ws.session === req.user.session) ws.close(4001)
    res.clearCookie('sid', cookie).json({ ok: true })
  })
  api.get('/me', (req, res) => {
    const { id, name, admin } = req.user
    res.json({ user: { id, name, admin }, channels: channels(), members: members(), maxUpload })
  })

  api.post('/invites', admin, json, (req, res) => {
    const uses = Math.min(100, Math.max(1, Math.trunc(Number(req.body?.uses)) || 1))
    const code = randomBytes(9).toString('base64url')
    run('INSERT INTO invites VALUES (?,?,?,0)', code, uses, Date.now() + 7 * DAY)
    res.status(201).json({ code, uses })
  })

  const removeFile = async (id) => {
    if (!id) return
    run('DELETE FROM files WHERE id = ?', id)
    await rm(join(filesDir, id), { force: true })
  }

  api.post('/channels', admin, json, (req, res) => {
    const name = String(req.body?.name ?? '').trim(), type = req.body?.type
    need(name && name.length <= 40, 400, 'El nombre debe tener entre 1 y 40 caracteres.')
    need(['text', 'voice'].includes(type), 400, 'Tipo de canal no válido.')
    const channel = { id: randomUUID(), name, type }
    run('INSERT INTO channels VALUES (?,?,?,?)', channel.id, name, type, Date.now())
    broadcast({ t: 'channels', channels: channels() })
    res.status(201).json(channel)
  })
  api.delete('/channels/:id', admin, async (req, res) => {
    const files = all('SELECT file_id id FROM messages WHERE channel_id = ? AND file_id IS NOT NULL', req.params.id)
    run('DELETE FROM channels WHERE id = ?', req.params.id)
    broadcast({ t: 'channels', channels: channels() })
    for (const f of files) await removeFile(f.id)
    await rooms.deleteRoom(req.params.id).catch(() => {}) // Nobody was in it.
    res.json({ ok: true })
  })

  api.delete('/members/:id', admin, async (req, res) => {
    need(req.params.id !== req.user.id, 400, 'No puedes expulsarte a ti mismo.')
    run('UPDATE users SET disabled = 1 WHERE id = ?', req.params.id)
    run('DELETE FROM sessions WHERE user_id = ?', req.params.id)
    for (const ws of wss.clients) if (ws.userId === req.params.id) ws.close(4001)
    for (const c of channels()) {
      if (c.type === 'voice') await rooms.removeParticipant(c.id, req.params.id).catch(() => {}) // Not in this room.
    }
    broadcast({ t: 'members', members: members() })
    res.json({ ok: true })
  })

  api.get('/channels/:id/messages', (req, res) => {
    const before = Number(req.query.before) || Number.MAX_SAFE_INTEGER
    res.json(all(`${MESSAGE} WHERE m.channel_id = ? AND m.id < ? ORDER BY m.id DESC LIMIT 50`, req.params.id, before).reverse())
  })
  api.post('/channels/:id/messages', json, (req, res) => {
    const text = String(req.body?.text ?? '').trim(), fileId = req.body?.fileId ? String(req.body.fileId) : null
    need(text || fileId, 400, 'El mensaje está vacío.')
    need(text.length <= 4000, 400, 'El mensaje supera los 4000 caracteres.')
    need(one("SELECT 1 FROM channels WHERE id = ? AND type = 'text'", req.params.id), 404, 'Ese canal ya no existe.')
    if (fileId) {
      need(one('SELECT 1 FROM files WHERE id = ? AND user_id = ?', fileId, req.user.id) &&
        !one('SELECT 1 FROM messages WHERE file_id = ?', fileId), 400, 'Archivo no válido.')
    }
    const { lastInsertRowid } = run('INSERT INTO messages (channel_id, user_id, text, file_id, created) VALUES (?,?,?,?,?)',
      req.params.id, req.user.id, text, fileId, Date.now())
    const message = one(`${MESSAGE} WHERE m.id = ?`, lastInsertRowid)
    broadcast({ t: 'message', message })
    res.status(201).json(message)
  })
  api.delete('/messages/:id', async (req, res) => {
    const m = one('SELECT * FROM messages WHERE id = ?', Number(req.params.id))
    need(m, 404, 'Ese mensaje ya no existe.')
    need(m.user_id === req.user.id || req.user.admin, 403, 'No puedes borrar ese mensaje.')
    run('DELETE FROM messages WHERE id = ?', m.id)
    await removeFile(m.file_id)
    broadcast({ t: 'message-deleted', id: m.id, channelId: m.channel_id })
    res.json({ ok: true })
  })

  api.post('/files', async (req, res) => {
    const name = String(req.query.name ?? 'archivo').replace(/[\\/\p{Cc}]/gu, '_').slice(0, 200) || 'archivo'
    const tooBig = () => new HttpError(413, `El archivo supera el límite de ${Math.round(maxUpload / 1048576)} MB.`)
    if (Number(req.headers['content-length']) > maxUpload) throw tooBig()
    const id = randomUUID(), path = join(filesDir, id)
    let size = 0
    const count = new Transform({
      transform(chunk, _enc, done) { size += chunk.length; done(size > maxUpload ? tooBig() : null, chunk) },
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
    const f = one('SELECT * FROM files WHERE id = ?', req.params.id)
    need(f, 404, 'Ese archivo ya no existe.')
    const inline = INLINE.has(f.mime) // Anything else (HTML, SVG…) could run scripts on our origin.
    res.attachment(f.name)
    if (inline) res.set('Content-Disposition', 'inline')
    res.type(inline ? f.mime : 'application/octet-stream')
    res.set('Cache-Control', 'private, max-age=86400')
    res.sendFile(f.id, { root: filesDir, dotfiles: 'deny' })
  })

  api.post('/voice/:id/token', async (req, res) => {
    need(one("SELECT 1 FROM channels WHERE id = ? AND type = 'voice'", req.params.id), 404, 'Ese canal ya no existe.')
    const token = new AccessToken(livekit.key, livekit.secret, { identity: req.user.id, name: req.user.name, ttl: '10m' })
    token.addGrant({ roomJoin: true, room: req.params.id, canPublish: true, canSubscribe: true, canPublishData: false })
    res.json({ url: livekit.url, token: await token.toJwt() })
  })

  api.use((_req, _res, next) => next(new HttpError(404, 'No existe.')))
  const dist = resolve(import.meta.dirname, '../dist')
  if (existsSync(dist)) {
    app.use(express.static(dist))
    app.use((req, res, next) => (req.method === 'GET' ? res.sendFile('index.html', { root: dist }) : next()))
  }
  app.use((err, _req, res, next) => {
    if (res.headersSent) return next(err)
    const status = err.status ?? 500
    if (status >= 500) console.error(err)
    res.status(status).json({ error: status >= 500 ? 'Error del servidor.' : err.message })
  })

  const server = createServer(app)
  server.requestTimeout = 0 // Large uploads on slow connections.
  server.on('upgrade', (req, socket, head) => {
    let sameOrigin = false
    try { sameOrigin = new URL(req.headers.origin).host === req.headers.host } catch { /* missing or malformed */ }
    const user = req.url === '/ws' && sameOrigin ? userFrom(req) : null
    if (!user) return socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n')
    wss.handleUpgrade(req, socket, head, (ws) => {
      Object.assign(ws, { userId: user.id, session: user.session, voice: null, alive: true })
      ws.on('pong', () => { ws.alive = true })
      ws.on('error', () => ws.terminate())
      ws.on('close', () => broadcast(presence()))
      ws.on('message', (raw) => {
        let msg
        try { msg = JSON.parse(raw) } catch { return }
        if (msg?.t !== 'voice') return
        const ok = msg.channelId && one("SELECT 1 FROM channels WHERE id = ? AND type = 'voice'", String(msg.channelId))
        ws.voice = ok ? String(msg.channelId) : null
        broadcast(presence())
      })
      broadcast(presence())
    })
  })
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue }
      ws.alive = false
      ws.ping()
    }
  }, 30_000)

  const close = async () => {
    clearInterval(heartbeat)
    for (const ws of wss.clients) ws.terminate()
    server.closeAllConnections()
    await new Promise((done) => server.close(done))
    db.close()
  }
  return { server, firstInvite, close }
}
