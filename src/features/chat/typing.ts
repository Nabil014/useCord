// Who is writing in a conversation. Nothing is stored: each app says so while you type, and forgets it by itself.
import { useEffect, useRef, useState } from 'react'
import type { ClientEvent } from '../../../shared/schema.ts'
import type { Subscribe } from '../../lib/events.ts'

/** While you type, it is said once every this long at most. */
const EVERY_MS = 3000
/** Without news for this long, the person has stopped. Longer than `EVERY_MS`, so it doesn't blink. */
const FORGET_MS = 6000

export function typingText(names: string[]) {
  if (!names.length) return ''
  if (names.length === 1) return `${names[0]} está escribiendo…`
  if (names.length > 3) return 'Varias personas están escribiendo…'
  return `${names.slice(0, -1).join(', ')} y ${names.at(-1)} están escribiendo…`
}

/** Who is writing in each conversation you can see, whether it is open or not. */
export function useTypists(subscribe: Subscribe) {
  const [typists, setTypists] = useState<Record<string, string[]>>({})
  useEffect(() => {
    const timers = new Map<string, ReturnType<typeof setTimeout>>()
    const forget = (channelId: string, userId: string) => {
      const key = `${channelId} ${userId}`
      clearTimeout(timers.get(key))
      if (timers.delete(key)) setTypists(({ [channelId]: here = [], ...rest }) => {
        const left = here.filter((x) => x !== userId)
        return left.length ? { ...rest, [channelId]: left } : rest
      })
    }
    const off = subscribe((e) => {
      if (e.t === 'reconnected') {
        for (const timer of timers.values()) clearTimeout(timer)
        timers.clear()
        return setTypists({})
      }
      if (e.t === 'message') return void (e.message.userId && forget(e.message.channelId, e.message.userId))
      if (e.t !== 'typing') return
      const { channelId, userId } = e, key = `${channelId} ${userId}`
      if (!e.typing) return forget(channelId, userId)
      clearTimeout(timers.get(key))
      timers.set(key, setTimeout(forget, FORGET_MS, channelId, userId))
      setTypists((all) => (all[channelId]?.includes(userId) ? all : { ...all, [channelId]: [...(all[channelId] ?? []), userId] }))
    })
    return () => {
      off()
      for (const timer of timers.values()) clearTimeout(timer)
    }
  }, [subscribe])
  return typists
}

/** Tells the others that you are writing in the open conversation. */
export function useSayTyping(channelId: string, tell: (e: ClientEvent) => void) {
  const said = useRef(0)
  // Leaving the chat: the others needn't wait to find out.
  useEffect(() => () => { if (said.current) tell({ t: 'typing', channelId, typing: false }) }, [channelId])
  /** Call it on every change of the box, and with `false` when what was there is sent. */
  return (writing: boolean) => {
    if (writing ? Date.now() - said.current < EVERY_MS : !said.current) return
    said.current = writing ? Date.now() : 0
    tell({ t: 'typing', channelId, typing: writing })
  }
}
