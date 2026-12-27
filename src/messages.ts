import type { Message, ServerEvent } from '../shared/schema.ts'

/** A channel's messages after something happened. Applying the same event twice changes nothing. */
export function change(list: Message[], channelId: string, e: ServerEvent | { t: 'reconnected' }): Message[] {
  if (e.t === 'message' && e.message.channelId === channelId) return list.some((m) => m.id === e.message.id) ? list : [...list, e.message]
  if (e.t === 'message-updated') return list.map((m) => (m.id === e.message.id ? e.message : m))
  if (e.t === 'message-deleted') return list.filter((m) => m.id !== e.id)
  return list
}
