import { useEffect, useRef } from 'react'
import type { Reaction, User } from '../../../shared/schema.ts'
import { cn } from '../../ui/cn.ts'
import { burst } from './burst.ts'
import { newSupers } from './messages.ts'

/** The button that turns super reactions on, while they are. */
export const SUPER = 'aria-pressed:bg-linear-100 aria-pressed:from-[#ff5fa8] aria-pressed:to-[#ffb84d] aria-pressed:text-[#24132f]'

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
    <div className="my-1.5 flex flex-wrap gap-1.5 empty:hidden" ref={row}>{list.map((r) => (
      <button data-slot="button" type="button" key={r.emoji} data-emoji={r.emoji}
        className={cn('min-h-7 rounded-full border border-transparent bg-raised px-2.5 text-sm font-semibold tabular-nums hover:bg-high aria-pressed:border-link aria-pressed:bg-mention pointer-coarse:min-h-11 pointer-coarse:px-3.5', r.supers.length && 'super')} aria-pressed={r.users.includes(user.id)}
        title={names(r.users) + (r.supers.length ? `\nSuperreacción de ${names(r.supers)}` : '')}
        aria-label={`${r.emoji} ${r.users.length}${r.supers.length ? ', con superreacción' : ''}`}
        onClick={() => onReact(r.emoji, r.supers.includes(user.id))}>{r.emoji} {r.users.length}</button>
    ))}</div>
  )
}
