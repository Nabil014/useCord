// Two-step verification.
import { randomBytes } from 'node:crypto'
import type { Request, Router } from 'express'
import * as input from '../../../shared/schema.ts'
import { need, parse, json } from '../../core/http.ts'
import { sha } from '../../core/crypto.ts'
import { newSecret, verify } from '../auth/totp.ts'
import type { Context } from '../../core/context.ts'

export function twoFactorRoutes(api: Router, ctx: Context) {
  const { one, run, membersChanged, endSessions, passwordIsRight, challenges, googleAccount, checkChallenge, removeSecondStep } = ctx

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

  api.post('/me/2fa/disable', json, async (req, res) => {
    await confirmAccount(req)
    removeSecondStep(req.user.id)
    res.json({ ok: true })
  })
}
