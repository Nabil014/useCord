// Everything the routes share, put together in the order each piece needs the others.
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { RoomServiceClient } from 'livekit-server-sdk'
import { TRANSCRIPT_MIME } from '../../shared/transcription.ts'
import { createSecondStep } from '../modules/account/second-step.ts'
import { createGoogle } from '../modules/auth/google.ts'
import { createChannels } from '../modules/channels/store.ts'
import { createFiles } from '../modules/files/store.ts'
import { createAnnouncer } from '../modules/messages/announce.ts'
import { createMeetings } from '../modules/meetings/store.ts'
import { createMessages } from '../modules/messages/store.ts'
import { createWork } from '../modules/requests/store.ts'
import { createTranscripts } from '../modules/transcription/transcripts.ts'
import { createAccess } from './access.ts'
import { hashPassword } from './crypto.ts'
import { openDb } from './db.ts'
import { createDirectory } from './directory.ts'
import { need, parse } from './http.ts'
import type { Options } from './options.ts'
import { createNotifier } from './notify.ts'
import { createPush } from './push.ts'
import { createRealtime } from './realtime.ts'
import { createRooms } from './rooms.ts'
import { createSessions } from './sessions.ts'

export type Context = Awaited<ReturnType<typeof createContext>>

export async function createContext(options: Options) {
  const { dataDir, livekit, maxUpload = 200 * 1024 * 1024, secureCookie = false, pushContact = 'mailto:usecord@example.com',
    transcriptionDir = resolve(import.meta.dirname, '../../vendor/tinyasr'), transcriptGraceMs = 4000 } = options
  const filesDir = resolve(dataDir, 'files')
  mkdirSync(filesDir, { recursive: true })
  const avatarDir = resolve(dataDir, 'avatars')
  mkdirSync(avatarDir, { recursive: true })
  const db = openDb(join(dataDir, 'usecord.db'))
  const rooms = new RoomServiceClient(livekit.internalUrl, livekit.key, livekit.secret)
  const dummyHash = await hashPassword(randomUUID())
  const push = createPush(db, pushContact, options.sendPush)

  const access = createAccess(db)
  const directory = createDirectory(db)
  const realtime = createRealtime({ ...access, ...directory, transcripts: () => ({ active: transcripts.active, watch: () => { transcripts.watch(); meetings.watch() } }) })
  const calls = createRooms({ db, access, realtime, rooms })
  const sessions = createSessions(db, realtime, secureCookie)
  const messages = createMessages(db, access, directory)
  const announcer = createAnnouncer({ db, access, realtime, push, messageById: messages.messageById })
  const files = createFiles(db, filesDir)
  const channels = createChannels({ db, realtime, rooms, removeFile: files.removeFile })

  const { channelFor, hears } = access
  const { clients, send } = realtime
  const people = (channelId: string) => [...new Set([...clients()].filter((ws) => ws.readyState === 1 && ws.voice === channelId).map((ws) => ws.userId))]
  const work = createWork(db)
  const transcripts: ReturnType<typeof createTranscripts> = createTranscripts({
    db, filesDir, engineDir: transcriptionDir, graceMs: transcriptGraceMs,
    people,
    need, parse,
    changed: () => realtime.sendPresence(),
    announce: (id) => { announcer.announce(id) },
    tell: (channelId, event) => {
      for (const ws of clients()) if (ws.voice === channelId && hears(ws.userId, channelId)) send(ws, event)
    },
    broadcast: realtime.broadcast,
    finished: (...file) => meetings.transcribed(...file), summed: (...summary) => meetings.summed(...summary),
    fileChannel: (userId, fileId) => {
      const sent = db.one<{ channel: string }>(`SELECT m.channel_id channel FROM files f JOIN message_files mf ON mf.file_id = f.id
        JOIN messages m ON m.id = mf.message_id WHERE f.id = ? AND f.mime = ?`, fileId, TRANSCRIPT_MIME)
      return sent && channelFor(userId, sent.channel) ? sent.channel : undefined
    },
  })

  const meetings: ReturnType<typeof createMeetings> = createMeetings({ db, access, realtime, rooms, work, people, graceMs: options.meetingGraceMs ?? 10_000, stopTranscript: (id) => transcripts.stop(id) })

  return {
    options, maxUpload, filesDir, avatarDir, transcriptionDir, livekit, rooms, dummyHash, push, db,
    one: db.one, all: db.all, run: db.run, together: db.together,
    ...access, ...directory, ...realtime, ...calls, ...sessions, ...messages, ...announcer, ...files, ...channels,
    ...createNotifier(db, realtime, push), ...work,
    ...createGoogle(options), ...createSecondStep(db, realtime), transcripts, meetings,
  }
}
