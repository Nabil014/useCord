// Signing up and in. These are the only routes without a session.
import { randomBytes, randomUUID } from 'node:crypto'
import type { Response, Router } from 'express'
import * as input from '../../../shared/schema.ts'
import { HttpError, need, parse, json } from '../../core/http.ts'
import { sha, hashPassword, checkPassword } from '../../core/crypto.ts'
import { verify } from './totp.ts'
import type { Context } from '../../core/context.ts'

export function authRoutes(api: Router, ctx: Context) {
  const {
    one, run, members, broadcast, cookie, startSession, endSessions, limit, dummyHash, challenges, googleAccount, checkChallenge,
    googleClientId, serverProfile,
  } = ctx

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
    res.status(201).json({ ok: true, first: !!invite.admin }) // Who opens the office has a few more steps.
  }

  // Without a limit of tries: a whole team may open theirs from one address, and the codes are too long to guess.
  api.get('/invites/:code', (req, res) => {
    const invite = one<{ admin: number; by: string | null }>(`SELECT i.admin, u.name by FROM invites i LEFT JOIN users u ON u.id = i.created_by AND u.disabled = 0
      WHERE i.code = ? AND i.uses_left > 0 AND i.expires > ?`, req.params.code!, Date.now())
    need(invite, 404, 'La invitación no es válida o ha caducado.')
    res.set('Cache-Control', 'no-store').json({ server: serverProfile().name, by: invite.by, first: !!invite.admin } satisfies input.Invitation)
  })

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
}
