// Emojis that float over the call, each with the name of who sent it.
import { useEffect, useRef, useState, type ReactElement } from 'react'
import { CHEERS } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import type { Subscribe } from '../../lib/events.ts'
import { useDismiss } from '../../lib/useDismiss.ts'

interface Cheer { id: number; emoji: string; userId: string; x: number }
const SHOWN_MS = 3200, MOST = 30

export function FloatingCheers({ channelId, subscribe, nameOf }: { channelId: string; subscribe: Subscribe; nameOf: (id: string) => string }) {
  const [all, setAll] = useState<Cheer[]>([])
  const last = useRef(0)
  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>()
    const stop = subscribe((e) => {
      if (e.t !== 'reaction' || e.channelId !== channelId) return
      const id = ++last.current
      setAll((now) => [...now.slice(1 - MOST), { id, emoji: e.emoji, userId: e.userId, x: 6 + (id * 37) % 78 }])
      const timer = setTimeout(() => { timers.delete(timer); setAll((now) => now.filter((c) => c.id !== id)) }, SHOWN_MS)
      timers.add(timer)
    })
    return () => { stop(); for (const t of timers) clearTimeout(t) }
  }, [channelId])
  return (
    <div className="pointer-events-none absolute inset-0 z-3 overflow-hidden">
      {all.map((c) => <span key={c.id} role="img" aria-label={`${c.emoji} de ${nameOf(c.userId)}`} className="cheer absolute bottom-3 grid justify-items-center gap-1" style={{ left: `${c.x}%` }}>
        <span className="text-[40px] leading-none">{c.emoji}</span><span className="max-w-30 truncate rounded-md bg-rail px-2 py-0.5 text-sm font-semibold text-ink">{nameOf(c.userId)}</span>
      </span>)}
    </div>
  )
}

/** `button` opens them: it gets whether they are open and how to change it. */
export function CheerPicker({ channelId, onError, button }: { channelId: string; onError: (work: Promise<unknown>) => void; button: (open: boolean, toggle: () => void) => ReactElement }) {
  const [open, setOpen] = useState(false)
  const box = useDismiss<HTMLSpanElement>(open, () => setOpen(false))
  return (
    <span ref={box} className="flex md:relative">
      {button(open, () => setOpen(!open))}
      {open && <span role="group" aria-label="Reacciones" className="absolute bottom-[calc(100%+8px)] left-1/2 z-5 grid w-max max-w-full -translate-x-1/2 grid-cols-[repeat(8,44px)] rounded-xl border border-line bg-rail p-1.5 shadow-pop max-[420px]:grid-cols-[repeat(6,44px)] md:max-w-none">
        {CHEERS.map((emoji) => <button key={emoji} data-slot="button" type="button" aria-label={`Enviar ${emoji}`} className="grid size-11 place-items-center rounded-lg text-2xl hover:bg-raised"
          onClick={() => onError(api(`/voice/${channelId}/reactions`, { method: 'POST', body: { emoji } }))}>{emoji}</button>)}
      </span>}
    </span>
  )
}
