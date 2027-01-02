// Your own account.
import type { Router } from 'express'
import * as input from '../../../shared/schema.ts'
import { need, parse, json } from '../../core/http.ts'
import { hashPassword } from '../../core/crypto.ts'
import type { Context } from '../../core/context.ts'

export function accountRoutes(api: Router, ctx: Context) {
  const {
    one, run, maxUpload, layoutFor, roles, positions, members, serverProfile, clients, sendLayout, membersChanged, cookie,
    endSessions, passwordIsRight, unreadFor, mutedBy, requestsOf, tasksOf, announcementsFor,
  } = ctx

  api.post('/logout', (req, res) => {
    run('DELETE FROM sessions WHERE hash = ?', req.user.session)
    for (const ws of clients()) if (ws.session === req.user.session) ws.close(4001)
    res.clearCookie('sid', cookie).json({ ok: true })
  })

  api.get('/me', (req, res) => {
    const { id, name, admin } = req.user
    const { twoStep, email, google } = one<{ twoStep: number; email: string | null; google: number }>(
      'SELECT totp IS NOT NULL twoStep, email, google_sub IS NOT NULL google FROM users WHERE id = ?', id)!
    res.json({ server: serverProfile(), user: { id, name, admin, twoStep, email, google: !!google }, ...layoutFor(id), roles: roles(), positions: positions(), members: members(), unread: unreadFor(id), muted: mutedBy(id), requests: requestsOf(id), tasks: tasksOf(id), announcements: announcementsFor(id), maxUpload })
  })

  api.patch('/me', json, (req, res) => {
    const { name, status, availability } = parse(input.profile, req.body)
    need(!one('SELECT 1 FROM users WHERE name = ? AND id != ?', name, req.user.id), 409, 'Ese nombre ya está en uso.')
    run('UPDATE users SET name = ?, status = ?, availability = coalesce(?, availability) WHERE id = ?', name, status, availability ?? null, req.user.id)
    membersChanged()
    sendLayout() // Private conversations are named after the other person.
    res.json({ ok: true })
  })

  /** Only a blocker gets through meanwhile. It ends by itself, or before if they say so. */
  api.put('/me/focus', json, (req, res) => {
    const { on } = parse(input.focus, req.body)
    run('UPDATE users SET focus_until = ? WHERE id = ?', on ? Date.now() + input.FOCUS_MS : null, req.user.id)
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
}
