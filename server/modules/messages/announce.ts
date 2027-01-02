import type { Channel, Message } from '../../../shared/schema.ts'
import { DAY } from '../../core/crypto.ts'
import type { Realtime } from '../../core/realtime.ts'
import type { Device } from '../../core/push.ts'
import type { Access } from '../../core/access.ts'
import type { Db } from '../../core/db.ts'
import type { createPush } from '../../core/push.ts'

interface Deps {
  db: Db
  access: Access
  realtime: Realtime
  push: ReturnType<typeof createPush>
  messageById: (id: number | bigint) => Message
}

export function createAnnouncer({ db: { all }, access: { channelFor, asSeen }, realtime: { clients, broadcast }, push, messageById }: Deps) {
  /** A mention or a private message, on every device of that person where useCord isn't on screen. */
  const pushMessage = (message: Message) => {
    const { id, channelId, userId, author, text, files } = message
    const devices = all<Device & { user: string; session: string; preview: number }>(
      `SELECT p.endpoint, p.p256dh, p.auth, p.preview, p.session, u.id user FROM push_subscriptions p
      JOIN sessions s ON s.hash = p.session AND s.expires > ? JOIN users u ON u.id = s.user_id
      WHERE u.id != ? AND u.availability != 'dnd' AND coalesce(u.focus_until, 0) < ?
        AND NOT EXISTS (SELECT 1 FROM muted_channels mc WHERE mc.user_id = u.id AND mc.channel_id = ?) AND (EXISTS (SELECT 1 FROM mentions x WHERE x.message_id = ? AND x.user_id = u.id)
        OR EXISTS (SELECT 1 FROM channels c WHERE c.id = ? AND c.mode = 'announce')
        OR EXISTS (SELECT 1 FROM channel_members cm JOIN channels c ON c.id = cm.channel_id AND c.direct = 1 WHERE c.id = ? AND cm.user_id = u.id))`,
      Date.now(), userId, Date.now(), channelId, id, channelId, channelId)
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

  /** Sends a message just saved to everyone who sees its channel. */
  const announce = (id: number | bigint) => {
    const message = messageById(id)
    broadcast({ t: 'message', message }, message.channelId)
    if (!message.callId) pushMessage(message) // A call has its own notice.
    return message
  }

  return { announce }
}
