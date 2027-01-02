// What follows from the shared state. Each one returns something that is already in it, or a plain value.
import { useMemo } from 'react'
import { channelPath, DAY, DECISIONS, MESSAGES, PEOPLE, TEAM } from '../lib/address.ts'
import { turnOf } from '../../shared/schema.ts'
import { leads } from '../lib/teams.ts'
import { useApp, usePick, type AppState } from './store.ts'

/** You, with the name and photo that change like anyone's. */
export const selfOf = (s: AppState) => s.members.find((m) => m.id === s.account.id) ?? s.newcomer
/** «No molestar» or concentrating: nothing rings or pops up. */
export const isQuiet = (s: AppState) => { const me = selfOf(s); return me.availability === 'dnd' || !!me.focus }
export const themeNow = (s: AppState) => s.trial ?? s.server.theme ?? 'oficina'

/** «Mi día», yours or the team's, and «Personas» and «Decisiones»: no channel is on screen. */
export const isDay = (s: AppState) => s.view === 'day' || s.view === 'crew' || s.view === 'people' || s.view === 'decisions'
/** The channel on screen. In your day there is none, and among the private messages there may be none yet. */
export const channelOf = (s: AppState) => {
  if (isDay(s)) return undefined
  const current = s.channels.find((c) => c.id === s.current)
  if (s.view === 'direct') return current?.direct ? current : undefined
  return current ?? s.channels.find((c) => c.type === 'text' && !c.direct)
}
export const addressOf = (s: AppState) => { const c = channelOf(s); return c ? channelPath(c.id) : s.view === 'direct' ? MESSAGES : s.view === 'crew' ? TEAM : s.view === 'people' ? PEOPLE : s.view === 'decisions' ? DECISIONS : DAY }
/** How many requests and announcements wait for you to do something. */
export const waitingOf = (s: AppState) => s.requests.filter((r) => turnOf(r) === s.account.id).length + s.announcements.length
export const isBoardOpen = (s: AppState) => { const c = channelOf(s); return !!c && s.drawing === c.id }
/** The chat of a voice room is open. */
export const isRoomChatOpen = (s: AppState) => { const c = channelOf(s); return c?.type === 'voice' && s.roomChat === c.id && !isBoardOpen(s) }
/** The conversation on screen, if any: its messages are read, not counted. */
export const readingOf = (s: AppState) => {
  const c = channelOf(s)
  return (c?.type === 'text' && !isBoardOpen(s)) || isRoomChatOpen(s) ? c?.id : undefined
}

export const callOf = (s: AppState) => s.channels.find((c) => c.id === s.callId)
/** The call is what the page shows. */
export const isCalling = (s: AppState) => !!s.callId && s.callId === channelOf(s)?.id && !isBoardOpen(s)
/** A private conversation where the other person is waiting. */
export const ringingOf = (s: AppState) =>
  s.channels.find((c) => !!c.peer && c.id !== s.callId && s.presence.voice[c.peer] === c.id && !s.ignored.includes(c.id))

export const useSelf = () => useApp(selfOf)
export const useOnline = () => {
  const online = useApp((s) => s.presence.online)
  return useMemo(() => new Set(online), [online])
}
/** The teams you run. */
export const useLed = () => {
  const self = useSelf(), { positions } = usePick('positions')
  return useMemo(() => self.roles.filter((t) => leads(self, t, positions)), [self, positions])
}
