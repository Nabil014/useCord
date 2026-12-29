import { MAX_MESSAGE } from '../shared/schema.ts'
import type { Message, Reaction, ServerEvent } from '../shared/schema.ts'

const number = new Intl.NumberFormat('es')
/** What to say about a text's length: nothing until it gets close to the limit. */
export function lengthNote(text: string): { over: boolean; text: string } | null {
  const left = MAX_MESSAGE - text.trim().length
  if (left > 1000) return null
  return left < 0 ? { over: true, text: `Caracteres de más: ${number.format(-left)} (máximo ${number.format(MAX_MESSAGE)}).` }
    : { over: false, text: `Caracteres restantes: ${number.format(left)}.` }
}

export const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
/** The part of a long text around what was searched, so the match is visible. */
export function excerpt(text: string, q: string) {
  if (text.length <= 300) return text
  // Folded one character at a time, to know where each one was.
  let folded = ''
  const from: number[] = []
  let at = 0
  for (const c of text) {
    const f = fold(c)
    for (let i = 0; i < f.length; i++) from.push(at)
    folded += f
    at += c.length
  }
  const start = Math.max(0, (from[folded.indexOf(fold(q))] ?? 0) - 60)
  return (start ? '…' : '') + text.slice(start, start + 300) + (start + 300 < text.length ? '…' : '')
}

/** The emojis that someone has just made a super reaction with. */
export const newSupers = (before: Reaction[], now: Reaction[]) => now.filter((r) =>
  r.supers.some((user) => !before.find((b) => b.emoji === r.emoji)?.supers.includes(user))).map((r) => r.emoji)

/** A channel's messages after something happened. Applying the same event twice changes nothing. */
export function change(list: Message[], channelId: string, e: ServerEvent | { t: 'reconnected' }): Message[] {
  if (e.t === 'message' && e.message.channelId === channelId) return list.some((m) => m.id === e.message.id) ? list : [...list, e.message]
  if (e.t === 'message-updated') return list.map((m) => (m.id === e.message.id ? e.message : m))
  if (e.t === 'message-deleted') return list.filter((m) => m.id !== e.id)
  return list
}

/** The same for its pinned messages, the last one pinned first. */
export function changePins(list: Message[], channelId: string, e: ServerEvent | { t: 'reconnected' }): Message[] {
  const id = e.t === 'message-deleted' ? e.id : e.t === 'message-updated' && e.message.channelId === channelId ? e.message.id : null
  if (id === null) return list
  const rest = list.filter((m) => m.id !== id)
  if (e.t === 'message-updated' && e.message.pinned) return [...rest, e.message].sort((a, b) => b.pinned! - a.pinned! || b.id - a.id)
  return rest.length === list.length ? list : rest
}
