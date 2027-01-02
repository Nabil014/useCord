import { DAY } from './crypto.ts'
import type { Db } from './db.ts'
import type { createPush, Device, Notice } from './push.ts'
import type { Realtime } from './realtime.ts'

/** A notice for one person, on every device of theirs where useCord isn't on screen. */
export function createNotifier({ all }: Db, { clients }: Realtime, push: ReturnType<typeof createPush>) {
  /** `urgent` also gets through to who is concentrating. */
  const notifyPerson = (userId: string, notice: Notice, urgent = false) => {
    const devices = all<Device & { session: string; preview: number }>(
      `SELECT p.endpoint, p.p256dh, p.auth, p.preview, p.session FROM push_subscriptions p
      JOIN sessions s ON s.hash = p.session AND s.expires > ? JOIN users u ON u.id = s.user_id
      WHERE u.id = ? AND u.disabled = 0 AND u.availability != 'dnd' AND (? OR coalesce(u.focus_until, 0) < ?)`, Date.now(), userId, Number(urgent), Date.now())
    for (const device of devices) {
      if ([...clients()].some((ws) => ws.readyState === 1 && ws.visible && ws.session === device.session)) continue
      push.send(device, { ...notice, body: device.preview ? [...notice.body].slice(0, 140).join('') : 'Ábrelo para verlo' }, DAY / 1000)
    }
  }
  return { notifyPerson }
}
