// Messages, their files and their reactions.
import { z } from 'zod'
import { id, messageId } from './common.ts'

export const MAX_MESSAGE = 20_000
/** Messages longer than this are shown folded. */
export const LONG_MESSAGE = 4000
const text = z.string().trim().max(MAX_MESSAGE, `El mensaje supera los ${MAX_MESSAGE} caracteres.`)
/** The ones offered first; any other emoji works too. */
export const REACTIONS = ['👍', '❤️', '😂', '🎉', '👀', '✅', '🙏', '😮'] as const
/** How many files one message carries. */
export const MAX_FILES = 10
export const newMessage = z.object({
  text: text.default(''),
  fileIds: z.array(id).max(MAX_FILES, `Un mensaje admite hasta ${MAX_FILES} archivos.`)
    .refine((ids) => new Set(ids).size === ids.length, 'Archivo no válido.').default([]),
  replyTo: messageId.optional(),
}).refine((m) => m.text || m.fileIds.length, 'El mensaje está vacío.')
export const editMessage = z.object({ text })
/** The conversation a message is forwarded to. */
export const forward = z.object({ to: id })
/** How many different emojis fit under one message. */
export const MAX_REACTIONS = 20
/** How many messages can be pinned in one conversation. */
export const MAX_PINS = 50
let emojiPattern: RegExp | undefined
/** Exactly one emoji, written the standard way, so that the same one is never counted apart. Built on first use: old browsers can't read it. */
export const isEmoji = (s: string) => (emojiPattern ??= new RegExp('^\\p{RGI_Emoji}$', 'v')).test(s)
/** `super`: the kind that bursts on everyone's screen. */
export const reaction = z.object({ emoji: z.string('Reacción no válida.').max(32, 'Reacción no válida.').refine(isEmoji, 'Reacción no válida.'), super: z.boolean().default(false) })
export const search = z.object({ q: z.string().trim().min(2, 'Escribe al menos 2 letras.').max(100) })
export const history = z.object({
  before: z.coerce.number().int().positive().optional(),
  /** Everything from this message on, to jump to a search result. */
  since: z.coerce.number().int().positive().optional(),
})
export const upload = z.object({ name: z.string().default('archivo') })
export const byMessage = z.object({ id: z.coerce.number('Identificador no válido.').int().positive() })
/** `supers`: which of its `users` made it a super reaction. */
export interface Reaction { emoji: string; users: string[]; supers: string[] }
export interface Attached { id: string; name: string; mime: string; size: number }
export interface Message {
  id: number; channelId: string; userId: string; author: string; text: string; created: number
  /** In the order they were attached. */
  files: Attached[]
  edited: number | null
  /** The quoted message; `replyAuthor` is null if it was deleted. */
  replyTo: number | null; replyAuthor: string | null; replyText: string | null
  reactions: Reaction[]
  mentions: string[]
  /** When it was pinned, and the name of who did it. */
  pinned: number | null; pinnedBy: string | null
  /** Who wrote it first, if it was forwarded. Never where it came from: that channel may be private. */
  forwardedFrom: string | null
  /** In a channel of announcements, who said they know. */
  acks: string[]
  /** The room it called everyone to. It may be gone. */
  callId: string | null
}
export type SearchResult = Message
