// What a room has on the table: its meeting, notes, cards and what earlier meetings left to do. Kept the same for everyone.
import { useCallback, useEffect, useState } from 'react'
import type { LiveMeeting, RoomWork } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import type { Subscribe } from '../../lib/events.ts'

/** The meeting with its times on this computer's clock. */
export interface Going extends Omit<LiveMeeting, 'elapsed' | 'timer'> { since: number; timer: { ends: number; total: number } | null }
export interface Work extends Omit<RoomWork, 'live'> { live: Going | null }

const going = (live: LiveMeeting | null): Going | null => {
  if (!live) return null
  const { elapsed, timer, ...rest } = live, now = Date.now()
  return { ...rest, since: now - elapsed, timer: timer && { ends: now + timer.left, total: timer.total } }
}

/** Null while it loads, or if this channel has none of it: a private call, or a room you were only let in to. */
export function useRoomWork(channelId: string, subscribe: Subscribe, has = true): Work | null {
  const [work, setWork] = useState<Work | null>(null)
  const load = useCallback(() => has ? api<RoomWork>(`/voice/${channelId}/meeting`).then((w) => setWork({ ...w, live: going(w.live) }), () => {}) : undefined, [channelId, has])
  useEffect(() => {
    void load()
    return subscribe((e) => {
      if (e.t === 'reconnected' || (e.t === 'meeting-saved' && e.channelId === channelId)) void load()
      if (e.t === 'meeting' && e.channelId === channelId) setWork((w) => w && { ...w, live: going(e.live) })
      if (e.t === 'notes' && e.channelId === channelId) setWork((w) => w && { ...w, notes: e.notes })
      if (e.t === 'cards' && e.channelId === channelId) setWork((w) => w && { ...w, cards: e.cards })
    })
  }, [load])
  return work
}
