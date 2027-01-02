import type { RoomServiceClient } from 'livekit-server-sdk'
import { need } from './http.ts'
import type { Realtime } from './realtime.ts'
import type { Access } from './access.ts'
import type { Db } from './db.ts'

interface Deps {
  db: Db
  access: Access
  realtime: Realtime
  rooms: RoomServiceClient
}

/** LiveKit's rooms, kept in step with who can see each channel. */
export function createRooms({ db: { one }, access: { channelFor, hears }, realtime: { clients, openBoard, sendLayout, sendPresence }, rooms }: Deps) {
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
  /** To be in the call, which is also for who was let in. */
  const enter = (userId: string, id: string) => {
    const channel = callable(userId, id) ?? hears(userId, id)
    need(channel && !(channel as { grouped?: number }).grouped && (channel.type === 'voice' || channel.direct), 404, 'Ese canal ya no existe.')
    return channel
  }
  const participants = (room: string) => rooms.listParticipants(room).catch(() => []) // Nobody has opened it.
  /** Takes out of the rooms whoever lost access. A token already handed out could let them back in, so this repeats. */
  const enforceRooms = async () => {
    for (const room of await rooms.listRooms().catch(() => [])) {
      for (const p of await participants(room.name)) {
        if (!one('SELECT 1 FROM users WHERE id = ?', p.identity)) continue // Not one of ours: load tests.
        if (!hears(p.identity, room.name)) await rooms.removeParticipant(room.name, p.identity).catch(() => {})
      }
    }
  }
  const accessChanged = async () => {
    for (const ws of clients()) {
      if (ws.voice && !hears(ws.userId, ws.voice)) ws.voice = null
      if (ws.board && !channelFor(ws.userId, ws.board)) openBoard(ws, null)
    }
    sendLayout()
    sendPresence()
    await enforceRooms()
  }

  return { callable, room, enter, participants, enforceRooms, accessChanged }
}
