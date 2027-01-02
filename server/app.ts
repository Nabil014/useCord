// Puts the server together. Each kind of thing has its routes in `modules/`; what they share is in `core/`.
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import express, { type ErrorRequestHandler, type NextFunction, type Request, type Response } from 'express'
import { TINYASR_PATH } from '../shared/transcription.ts'
import { createContext } from './core/context.ts'
import { HttpError, json, need } from './core/http.ts'
import type { Options } from './core/options.ts'
import { seed } from './core/seed.ts'
import { listen } from './core/socket.ts'
import { appearanceRoutes } from './modules/account/appearance.ts'
import { accountRoutes } from './modules/account/routes.ts'
import { twoFactorRoutes } from './modules/account/two-factor.ts'
import { authRoutes } from './modules/auth/routes.ts'
import { boardRoutes } from './modules/board/routes.ts'
import { categoryRoutes } from './modules/channels/categories.ts'
import { personalRoutes } from './modules/channels/personal.ts'
import { channelRoutes } from './modules/channels/routes.ts'
import { startSweep } from './modules/channels/sweep.ts'
import { conversationRoutes } from './modules/conversations/routes.ts'
import { fileRoutes } from './modules/files/routes.ts'
import { meetingRoutes } from './modules/meetings/routes.ts'
import { meetingRecordRoutes } from './modules/meetings/records.ts'
import { memberRoutes } from './modules/members/routes.ts'
import { announcementRoutes } from './modules/messages/announcements.ts'
import { messageRoutes } from './modules/messages/routes.ts'
import { pushRoutes } from './modules/push/routes.ts'
import { adminRoutes } from './modules/server/admin.ts'
import { officeRoutes } from './modules/server/office.ts'
import { serverRoutes } from './modules/server/routes.ts'
import { reportRoutes } from './modules/reports/routes.ts'
import { requestRoutes, startReminders } from './modules/requests/routes.ts'
import { soundboardRoutes } from './modules/soundboard/routes.ts'
import { talkRoutes } from './modules/talk/routes.ts'
import { taskRoutes } from './modules/tasks/routes.ts'
import { positionRoutes } from './modules/teams/positions.ts'
import { teamRoutes } from './modules/teams/routes.ts'
import { moderationRoutes } from './modules/voice/moderation.ts'
import { voiceRoutes } from './modules/voice/routes.ts'

export type { Options } from './core/options.ts'

export async function createApp(options: Options) {
  const ctx = await createContext(options)
  const { db, push, clients, room, enter, transcripts, meetings, userFrom } = ctx
  const firstInvite = seed(db)

  const app = express()
  app.disable('x-powered-by')
  if (options.trustProxy) app.set('trust proxy', 1)
  app.use((_req, res, next) => {
    const referrer = options.googleClientId ? (options.secureCookie ? 'strict-origin-when-cross-origin' : 'no-referrer-when-downgrade') : 'same-origin'
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': referrer })
    next()
  })
  const api = express.Router()
  app.use('/api', api)

  // For the reverse proxy and the monitor: no session, nothing private.
  api.get('/health', (_req, res) => { db.one('SELECT 1'); res.json({ ok: true }) })
  authRoutes(api, ctx)

  // Everything below needs an account.
  api.use((req, _res, next) => {
    const user = userFrom(req)
    need(user, 401, 'Inicia sesión.')
    req.user = user
    next()
  })
  for (const routes of [
    accountRoutes, appearanceRoutes, twoFactorRoutes, pushRoutes, serverRoutes, officeRoutes, adminRoutes, memberRoutes, teamRoutes, positionRoutes,
    channelRoutes, categoryRoutes, personalRoutes, messageRoutes, announcementRoutes, conversationRoutes, fileRoutes,
    requestRoutes, talkRoutes, taskRoutes, reportRoutes, boardRoutes, soundboardRoutes, voiceRoutes, moderationRoutes,
    meetingRoutes, meetingRecordRoutes,
  ]) routes(api, ctx)
  transcripts.routes(api, json, (userId, id) => room(userId, id).id, (userId, id) => enter(userId, id).id)
  api.use((_req, _res, next) => next(new HttpError(404, 'No existe.')))

  app.use(TINYASR_PATH, express.static(ctx.transcriptionDir, { index: false }), (_req, res) => { res.sendStatus(404) })
  const dist = resolve(import.meta.dirname, '../dist')
  if (existsSync(dist)) {
    app.use(express.static(dist))
    app.use((req: Request, res: Response, next: NextFunction) => (req.method === 'GET' ? res.sendFile('index.html', { root: dist }) : next()))
  }
  const failed: ErrorRequestHandler = (err: Error & { status?: number }, _req, res, next) => {
    if (res.headersSent) return next(err)
    const status = err.status ?? 500
    if (status >= 500) console.error(err)
    res.status(status).json({ error: status >= 500 ? 'Error del servidor.' : err.message, ...(err instanceof HttpError && err.extra) })
  }
  app.use(failed)

  const server = createServer(app)
  server.requestTimeout = 0 // Large uploads on slow connections.
  const stopListening = listen(server, ctx)
  const stopSweep = startSweep(ctx)
  const stopReminders = startReminders(ctx)

  const close = async () => {
    stopListening()
    stopSweep()
    stopReminders()
    transcripts.close()
    meetings.close()
    for (const ws of clients()) ws.terminate()
    server.closeAllConnections()
    await new Promise<unknown>((done) => server.close(done))
    push.close()
    db.close()
  }
  return { server, firstInvite, close }
}
