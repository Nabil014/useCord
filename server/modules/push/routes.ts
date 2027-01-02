import type { Router } from 'express'
import * as input from '../../../shared/schema.ts'
import { need, parse, json } from '../../core/http.ts'
import type { Context } from '../../core/context.ts'
import type { Device } from '../../core/push.ts'

export function pushRoutes(api: Router, ctx: Context) {
  const { one, run, push, serverProfile } = ctx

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
}
