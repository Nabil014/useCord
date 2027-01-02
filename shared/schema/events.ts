// What goes through the WebSocket.
import { z } from 'zod'
import type { SummaryEvent, Transcribing, TranscriptEvent } from '../transcription.ts'
import type { BoardElement } from './board.ts'
import type { Category, Channel } from './channels.ts'
import { id, coordinate } from './common.ts'
import type { MeetingEvent } from './meetings.ts'
import type { Message } from './messages.ts'
import type { HelpRequest, TalkHow, Task } from './requests.ts'
import type { Member, Role, Position, ServerProfile } from './team.ts'
import type { BoardSound } from './voice.ts'

export const clientEvent = z.discriminatedUnion('t', [
  /** Which room you are in, and whether your microphone and your sound are off there. */
  z.object({ t: z.literal('voice'), channelId: id.nullable(), muted: z.boolean().default(false), deaf: z.boolean().default(false), camera: z.boolean().default(false) }),
  /** Which whiteboard you have open. The answer is `board-open`: from then on you get its changes. */
  z.object({ t: z.literal('board'), channelId: id.nullable() }),
  /** Where your pointer is on it. */
  z.object({ t: z.literal('pointer'), x: coordinate, y: coordinate, laser: z.boolean(), down: z.boolean() }),
  /** Whether the page is on screen. If it is, it shows its own notices. */
  z.object({ t: z.literal('visible'), visible: z.boolean() }),
  /** You are writing in that conversation, or you have stopped. */
  z.object({ t: z.literal('typing'), channelId: id, typing: z.boolean() }),
])
export type ClientEvent = z.input<typeof clientEvent>
/** `muted`, `deaf`, `cameras`, `topics` (each room's status) and `ages` (how long, in ms, each room has had people) only cover rooms you can see.
 * `busy` is who talks where you can't see: in a room, whose name isn't told, or in a private call. */
export interface Presence { t: 'presence'; online: string[]; voice: Record<string, string>; muted: string[]; deaf: string[]; cameras: string[]; topics: Record<string, string>; ages: Record<string, number>; transcribing: Record<string, Transcribing>; busy: Record<string, 'room' | 'call'> }
export type ServerEvent =
  | TranscriptEvent
  | SummaryEvent
  | MeetingEvent
  | Presence
  | { t: 'server'; server: ServerProfile }
  | { t: 'channels'; channels: Channel[]; categories: Category[] }
  | { t: 'members'; members: Member[] }
  | { t: 'roles'; roles: Role[] }
  | { t: 'positions'; positions: Position[] }
  | { t: 'message'; message: Message }
  /** Someone else is writing, or has stopped. */
  | { t: 'typing'; channelId: string; userId: string; typing: boolean }
  | { t: 'channel-muted'; channelId: string; muted: boolean }
  | { t: 'message-updated'; message: Message }
  | { t: 'message-deleted'; id: number; channelId: string }
  | { t: 'sounds'; sounds: BoardSound[] }
  /** Someone played a sound in the room you are in. */
  | { t: 'sound'; channelId: string; userId: string; id: string; emoji: string }
  | { t: 'board-open'; channelId: string }
  | { t: 'board'; channelId: string; elements: BoardElement[] }
  /** `key` tells apart two windows of the same person. */
  | { t: 'pointer'; channelId: string; key: string; userId: string; x: number; y: number; laser: boolean; down: boolean }
  | { t: 'pointer-gone'; channelId: string; key: string }
  /** `due`: you put it off, and it is time. */
  /** `how`: they want to talk about it now, and for an invitation, where. */
  | { t: 'request'; request: HelpRequest; due?: boolean; how?: TalkHow; channelId?: string }
  /** Someone asks to be let in to the room you are in, and someone else answered. */
  | { t: 'knock'; channelId: string; userId: string; name: string; text: string }
  | { t: 'knock-over'; channelId: string; userId: string }
  | { t: 'door'; channelId: string; open: boolean }
  | { t: 'task'; task: Task }
  | { t: 'task-deleted'; id: string }
  /** Someone has read a channel of announcements up to there. */
  | { t: 'seen'; channelId: string; userId: string; id: number }
  /** Someone calls everyone in a channel: `message` says why and to which room. */
  | { t: 'call-all'; message: Message; channel: string; urgent: boolean }
  /** Something in «Mi equipo» is different. */
  | { t: 'team-changed' }
  | { t: 'focus-over' }
  /** What a moderator did to you in a call. */
  | { t: 'muted'; channelId: string }
  | { t: 'move'; from: string; channelId: string }
