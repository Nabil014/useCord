// Everything said so far, beside the call, to catch up on what you missed.
import { useLayoutEffect, useRef } from 'react'
import type { Mark } from '../../../shared/transcription.ts'
import { personStyle } from '../../lib/people.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { Button } from '../../ui/Button.tsx'
import { cn } from '../../ui/cn.ts'
import { Hint } from '../../ui/Text.tsx'
import { clock, type Line } from './useLive.ts'

const said = 'flex gap-2.5 rounded-lg p-1.5 text-sm'
const who = 'font-semibold text-(--person-text)'

export function LivePanel({ lines, marks, draft, userId, nameOf, onClose }: { lines: Line[]; marks: Mark[]; draft: string; userId: string; nameOf: (id: string) => string; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const atEnd = useRef(true)
  useLayoutEffect(() => { if (atEnd.current) box.current!.scrollTop = box.current!.scrollHeight }, [lines, marks, draft])
  // A mark belongs to the last sentence said before it, as in the finished transcript.
  const marked = new Set(marks.map((m) => Math.max(0, lines.findLastIndex((l) => l.at <= m.at))))
  return (
    // Too narrow for both: the text covers the call until you hide it.
    <section className="flex min-h-0 w-75 shrink-0 flex-col rounded-xl bg-side @max-[700px]:absolute @max-[700px]:inset-0 @max-[700px]:z-4 @max-[700px]:w-auto" aria-label="Texto en vivo">
      <header className="flex items-center justify-between gap-2 pt-2 pr-2 pb-1 pl-3.5"><h3 className="text-base font-bold">En vivo</h3><Button size="sm" onClick={onClose}>Ocultar</Button></header>
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-auto px-2 pt-1 pb-2" role="log" tabIndex={0} ref={box}
        onScroll={(e) => { const el = e.currentTarget; atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40 }}>
        {!lines.length && !draft && <Hint className="p-1.5">Aquí aparece lo que se diga.</Hint>}
        {lines.map((l, i) => (
          <div key={`${l.userId}-${l.at}`} className={cn(said, marked.has(i) && 'bg-mention')} style={personStyle(l.userId)}>
            <Avatar id={l.userId} name={nameOf(l.userId)} className="size-7.5 text-sm" />
            <p className="min-w-0 wrap-anywhere"><b className={who}>{nameOf(l.userId)}</b> <time>{clock(l.at)}</time>{marked.has(i) && <span role="img" aria-label="Momento marcado"> ★</span>}<br />{l.text}</p>
          </div>
        ))}
        {draft && <div className={cn(said, 'opacity-75')} style={personStyle(userId)} aria-hidden="true"><Avatar id={userId} name={nameOf(userId)} className="size-7.5 text-sm" /><p className="min-w-0 wrap-anywhere"><b className={who}>{nameOf(userId)}</b><br />{draft}…</p></div>}
      </div>
    </section>
  )
}
