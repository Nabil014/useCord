// What the live connection and the call tell the rest of the app.
import type { ServerEvent } from '../../shared/schema.ts'

/** What the chat listens to: server events, plus our own notice that the socket came back. */
export type AppEvent = ServerEvent | { t: 'reconnected' }
export type Subscribe = (listener: (e: AppEvent) => void) => () => void

/** What the call you are in knows about each person. */
export interface Live { muted: boolean; camera: boolean; speaking: boolean; sharing: boolean }
