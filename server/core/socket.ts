import { randomUUID } from 'node:crypto'
import * as input from '../../shared/schema.ts'
import type { Context } from './context.ts'
import type { Server } from 'node:http'

/** The WebSocket of each window: what it says and when it stops answering. Returns how to stop watching. */
export function listen(server: Server, { userFrom, wss, clients, send, toBoard, openBoard, sendPresence, channelFor, callable, hears }: Context) {
  server.on('upgrade', (req, socket, head) => {
    let sameOrigin = false
    try { sameOrigin = new URL(req.headers.origin ?? '').host === req.headers.host } catch { /* missing or malformed */ }
    const user = req.url === '/ws' && sameOrigin ? userFrom(req) : null
    if (!user) return socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n')
    wss.handleUpgrade(req, socket, head, (socket) => {
      const ws = Object.assign(socket, { userId: user.id, session: user.session, voice: null as string | null, muted: false, deaf: false, camera: false, alive: true, key: randomUUID(), board: null as string | null, visible: false })
      ws.on('pong', () => { ws.alive = true })
      ws.on('error', () => ws.terminate())
      ws.on('close', () => { openBoard(ws, null); sendPresence() })
      ws.on('message', (raw) => {
        let data: unknown
        try { data = JSON.parse(String(raw)) } catch { return }
        const event = input.clientEvent.safeParse(data)
        if (!event.success) return
        if (event.data.t === 'visible') { ws.visible = event.data.visible; return }
        if (event.data.t === 'board') return openBoard(ws, event.data.channelId)
        if (event.data.t === 'typing') {
          const { channelId, typing } = event.data
          if (!channelFor(ws.userId, channelId)) return
          // Only to the others who can see it: not to your own other devices.
          for (const other of clients()) if (other.userId !== ws.userId && channelFor(other.userId, channelId)) send(other, { t: 'typing', channelId, userId: ws.userId, typing })
          return
        }
        if (event.data.t === 'pointer') {
          if (ws.board && channelFor(ws.userId, ws.board)) toBoard(ws.board, { ...event.data, channelId: ws.board, key: ws.key, userId: ws.userId }, ws)
          return
        }
        const { channelId } = event.data
        const ok = channelId && (callable(ws.userId, channelId) ?? (hears(ws.userId, channelId)?.type === 'voice'))
        ws.voice = ok ? channelId : null
        ws.muted = !!ok && event.data.muted
        ws.deaf = !!ok && event.data.deaf
        ws.camera = !!ok && event.data.camera
        sendPresence()
      })
      sendPresence()
    })
  })
  const heartbeat = setInterval(() => {
    for (const ws of clients()) {
      if (!ws.alive) { ws.terminate(); continue }
      ws.alive = false
      ws.ping()
    }
  }, 30_000)
  return () => clearInterval(heartbeat)
}
