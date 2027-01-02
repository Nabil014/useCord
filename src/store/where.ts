// Where someone is for you, and so what happens when you want to talk to them.
import type { Member, Presence } from '../../shared/schema.ts'

/** `here`: in your same room. `free`: it can ring. `room`: in one you can enter. `door`: in a private one. `talking`: in a call you can't join, or you are in one too.
 * `quiet`: doesn't want to be interrupted. `away`: isn't there. */
export type Where = 'here' | 'free' | 'room' | 'door' | 'talking' | 'quiet' | 'away'

export function whereIs(person: Pick<Member, 'id' | 'availability' | 'focus'>, { online, voice, busy }: Pick<Presence, 'online' | 'voice' | 'busy'>, callId: string | null, canEnter: (room: string) => boolean): Where {
  const room = voice[person.id]
  if (room && room === callId) return 'here'
  if (!online.includes(person.id) || person.availability === 'away') return 'away'
  if (person.focus || person.availability === 'dnd') return 'quiet'
  if (!room && !busy[person.id]) return 'free'
  if (callId) return 'talking'
  return room ? canEnter(room) ? 'room' : 'talking' : busy[person.id] === 'room' ? 'door' : 'talking'
}
