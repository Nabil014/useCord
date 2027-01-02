import { useEffect, useRef } from 'react'
import type { Reaction, User } from '../../../shared/schema.ts'
import { burst } from './burst.ts'
import { newSupers } from './messages.ts'

export function Reactions({ list, user, nameOf, onReact }: { list: Reaction[]; user: User; nameOf: (id: string) => string; onReact: (emoji: string, big: boolean) => void }) {
  const row = useRef<HTMLDivElement>(null)
  const before = useRef(list)
  useEffect(() => {
    const fresh = newSupers(before.current, list)
    before.current = list
    if (!fresh.length) return
    // Once the chat has finished moving to make room for it.
    const frame = requestAnimationFrame(() => {
      for (const button of row.current?.children ?? []) {
        const { emoji } = (button as HTMLElement).dataset
        if (emoji && fresh.includes(emoji)) burst(button, emoji)
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [list])
  const names = (ids: string[]) => ids.map(nameOf).filter(Boolean).join(', ')
  return (
    <div className="reactions" ref={row}>{list.map((r) => (
      <button key={r.emoji} data-emoji={r.emoji} className={r.supers.length ? 'super' : undefined} aria-pressed={r.users.includes(user.id)}
        title={names(r.users) + (r.supers.length ? `\nSuperreacción de ${names(r.supers)}` : '')}
        aria-label={`${r.emoji} ${r.users.length}${r.supers.length ? ', con superreacción' : ''}`}
        onClick={() => onReact(r.emoji, r.supers.includes(user.id))}>{r.emoji} {r.users.length}</button>
    ))}</div>
  )
}
