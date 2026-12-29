// Who is writing in a conversation. Nothing is stored: each app says so while you type, and forgets it by itself.
import { useEffect, useRef, useState } from 'react'
import type { ClientEvent } from '../shared/schema.ts'
import type { Subscribe } from './App.tsx'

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

export function useTyping(channelId: string, tell: (e: ClientEvent) => void, subscribe: Subscribe) {
  const [others, setOthers] = useState<string[]>([])
  const said = useRef(0)
  /** Call it on every change of the box, and with `false` when what was there is sent. */
  const typing = (writing: boolean) => {
    if (writing ? Date.now() - said.current < EVERY_MS : !said.current) return
    said.current = writing ? Date.now() : 0
    tell({ t: 'typing', channelId, typing: writing })
  }
  useEffect(() => {
    const timers = new Map<string, ReturnType<typeof setTimeout>>()
    const forget = (id: string) => {
      clearTimeout(timers.get(id))
      if (timers.delete(id)) setOthers((all) => all.filter((x) => x !== id))
    }
    const off = subscribe((e) => {
      if (e.t === 'reconnected') return [...timers.keys()].forEach(forget)
      if (e.t === 'message' && e.message.channelId === channelId) return void (e.message.userId && forget(e.message.userId))
      if (e.t !== 'typing' || e.channelId !== channelId) return
      if (!e.typing) return forget(e.userId)
      clearTimeout(timers.get(e.userId))
      timers.set(e.userId, setTimeout(forget, FORGET_MS, e.userId))
      setOthers((all) => (all.includes(e.userId) ? all : [...all, e.userId]))
    })
    return () => {
      off()
      for (const timer of timers.values()) clearTimeout(timer)
      // Leaving the chat: the others needn't wait to find out.
      if (said.current) tell({ t: 'typing', channelId, typing: false })
    }
  }, [channelId])
  return { others, typing }
}
