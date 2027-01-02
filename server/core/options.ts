import type { FindKey } from '../modules/auth/google-token.ts'
import type { SendPush } from './push.ts'

export interface Options {
  googleClientId?: string
  googleKeys?: FindKey
  dataDir: string
  livekit: { url: string; internalUrl: string; key: string; secret: string }
  maxUpload?: number
  secureCookie?: boolean
  trustProxy?: boolean
  /** How often rooms are checked, and how long a temporary one may stay empty. */
  sweepMs?: number
  temporaryGraceMs?: number
  /** How long who was let in to a private room may be out of it before the door closes. */
  guestGraceMs?: number
  /** How long each person waits between two sounds of the soundboard. */
  soundGapMs?: number
  /** Who the push services can write to about this server: an https: or mailto: address. */
  pushContact?: string
  /** Where `npm run transcripcion` left the engine and the models. Without them, calls are not transcribed. */
  transcriptionDir?: string
  /** How long a finished transcript waits for the last words, and an empty room for its people. */
  transcriptGraceMs?: number
  /** How long an empty room waits for its people before its meeting ends. */
  meetingGraceMs?: number
  /** Replaces the real delivery in the tests. */
  sendPush?: SendPush
}
