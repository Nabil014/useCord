import { useEffect, useRef, useState } from 'react'
import type { Subscribe } from '../../../lib/events.ts'
import { isOff, volumeOf } from '../volumes.ts'
import { boardSeconds, boardVolume, playBoard, stopBoard } from './audio.ts'

/** The sounds people play, heard also while you look at something else. Returns the emoji to show on whoever played one. */
export function useSoundboard({ channelId, userId, deaf, subscribe }: { channelId: string; userId: string; deaf: boolean; subscribe: Subscribe }) {
  const [played, setPlayed] = useState<Record<string, { emoji: string }>>({})
  const deafNow = useRef(deaf)
  deafNow.current = deaf
  useEffect(() => {
    let stopped = false
    const off = subscribe((e) => {
      if (e.t !== 'sound' || e.channelId !== channelId) return
      // Someone you turned down is turned down here too.
      const volume = (boardVolume() / 100) * (e.userId === userId ? 1 : isOff('silenced', e.userId) ? 0 : volumeOf(e.userId) / 100)
      playBoard(e.id, volume, () => !stopped && !deafNow.current).catch(() => {}) // Deleted meanwhile.
      const now = { emoji: e.emoji }
      setPlayed((all) => ({ ...all, [e.userId]: now }))
      const clear = () => setPlayed(({ [e.userId]: shown, ...rest }) => (shown && shown !== now ? { ...rest, [e.userId]: shown } : rest))
      boardSeconds(e.id).catch(() => 1).then((seconds) => setTimeout(clear, Math.max(1, seconds) * 1000))
    })
    return () => { stopped = true; off(); stopBoard() }
  }, [channelId])
  useEffect(() => { if (deaf) stopBoard() }, [deaf])
  return played
}
