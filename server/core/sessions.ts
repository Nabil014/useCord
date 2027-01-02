import { randomBytes } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { Request, RequestHandler, Response } from 'express'
import type { User } from '../../shared/schema.ts'
import { need } from './http.ts'
import { DAY, sha, checkPassword } from './crypto.ts'
import type { Realtime } from './realtime.ts'
import type { Db } from './db.ts'

declare global {
  namespace Express { interface Request { user: SessionUser } }
}
type SessionUser = User & { session: string }

const SESSION_MS = 30 * DAY

/** Who is asking, and from which device. */
export function createSessions({ one, run }: Db, { clients }: Realtime, secureCookie: boolean) {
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

  const endSessions = (userId: string, except = '') => {
    run('DELETE FROM sessions WHERE user_id = ? AND hash != ?', userId, except)
    for (const ws of clients()) if (ws.userId === userId && ws.session !== except) ws.close(4001)
  }

  const passwordIsRight = async (req: Request, password: string) => {
    const { password: stored } = one<{ password: string }>('SELECT password FROM users WHERE id = ?', req.user.id)!
    need(await checkPassword(password, stored), 403, 'La contraseña no es correcta.')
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

  return { userFrom, cookie, startSession, endSessions, passwordIsRight, limit }
}
