import { WebSocket, WebSocketServer } from 'ws'
import type { Presence, ServerEvent } from '../../shared/schema.ts'
import type { Access } from './access.ts'
import type { Directory } from './directory.ts'
import type { Transcribing } from '../../shared/transcription.ts'

export type Client = WebSocket & { userId: string; session: string; voice: string | null; muted: boolean; deaf: boolean; camera: boolean; alive: boolean; key: string; board: string | null; visible: boolean }

interface Deps extends Pick<Access, 'channelFor' | 'hears' | 'isPrivateCall' | 'layoutFor'>, Pick<Directory, 'members'> {
  /** Made later than this: they need to send events themselves. */
  transcripts: () => { active: () => Record<string, Transcribing>; watch: () => void }
}

/** Who is connected, and what is sent to them. */
export function createRealtime({ channelFor, hears, isPrivateCall, layoutFor, members, transcripts }: Deps) {
  // ---- realtime ----
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 })
  const clients = () => wss.clients as Set<Client>
  const send = (ws: Client, event: ServerEvent) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(event)) }
  const broadcast = (event: ServerEvent, channelId?: string) => {
    for (const ws of clients()) if (!channelId || channelFor(ws.userId, channelId)) send(ws, event)
  }
  /** To whoever has that whiteboard open. */
  const toBoard = (channelId: string, event: ServerEvent, except?: Client) => {
    for (const ws of clients()) if (ws !== except && ws.board === channelId && channelFor(ws.userId, channelId)) send(ws, event)
  }
  const openBoard = (ws: Client, channelId: string | null) => {
    if (ws.board && ws.board !== channelId) toBoard(ws.board, { t: 'pointer-gone', channelId: ws.board, key: ws.key }, ws)
    ws.board = channelId && channelFor(ws.userId, channelId) ? channelId : null
    if (ws.board) send(ws, { t: 'board-open', channelId: ws.board })
  }
  /** What each voice room is doing, written by someone inside. */
  const topics = new Map<string, string>()
  /** Since when each voice room has had someone in it. */
  const occupied = new Map<string, number>()
  const presenceFor = (userId: string): Presence => {
    const online = new Set<string>(), voice: Record<string, string> = {}, muted: string[] = [], deaf: string[] = [], cameras: string[] = [], busy: Presence['busy'] = {}
    for (const ws of clients()) {
      if (ws.readyState !== 1) continue
      online.add(ws.userId)
      if (!ws.voice) continue
      if (!hears(userId, ws.voice)) { busy[ws.userId] = isPrivateCall(ws.voice) ? 'call' : 'room'; continue }
      voice[ws.userId] = ws.voice
      if (ws.muted) muted.push(ws.userId)
      if (ws.deaf) deaf.push(ws.userId)
      if (ws.camera) cameras.push(ws.userId)
    }
    const seen = Object.fromEntries([...topics].filter(([id]) => hears(userId, id)))
    const now = Date.now()
    const ages = Object.fromEntries([...occupied].filter(([id]) => hears(userId, id)).map(([id, since]) => [id, now - since]))
    const transcribing = Object.fromEntries(Object.entries(transcripts().active()).filter(([id]) => hears(userId, id)))
    return { t: 'presence', online: [...online], voice, muted, deaf, cameras, topics: seen, ages, transcribing, busy }
  }
  const inRoom = (id: string, userId?: string) => [...clients()].some((ws) => ws.readyState === 1 && ws.voice === id && (!userId || ws.userId === userId))
  const sendPresence = () => {
    transcripts().watch()
    for (const id of topics.keys()) if (!inRoom(id)) topics.delete(id) // A room's status goes with its last person.
    for (const id of occupied.keys()) if (!inRoom(id)) occupied.delete(id)
    for (const ws of clients()) if (ws.readyState === 1 && ws.voice && !occupied.has(ws.voice)) occupied.set(ws.voice, Date.now())
    for (const ws of clients()) send(ws, presenceFor(ws.userId))
  }

  const sendLayout = () => { for (const ws of clients()) send(ws, { t: 'channels', ...layoutFor(ws.userId) }) }

  const membersChanged = () => broadcast({ t: 'members', members: members() })
  const tell = (userId: string, event: ServerEvent) => { for (const ws of clients()) if (ws.userId === userId) send(ws, event) }

  const teamChanged = () => broadcast({ t: 'team-changed' })

  return { wss, clients, send, broadcast, toBoard, openBoard, topics, inRoom, sendPresence, sendLayout, membersChanged, teamChanged, tell }
}
export type Realtime = ReturnType<typeof createRealtime>
