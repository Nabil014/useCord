import { useEffect, type ReactNode } from 'react'
import { play, stopRing } from '../../lib/sounds.ts'
import { Avatar } from '../../ui/Avatar.tsx'

/** Someone calls: who, why and what you can answer. It rings until it is taken away. */
export function Ringing({ id, from, label, title, reason, silent = false, children }: {
  /** Another call starts ringing again. */
  id: string; from: { id: string; name: string }; label: string; title: ReactNode; reason?: string | undefined; silent?: boolean; children: ReactNode
}) {
  useEffect(() => {
    if (silent) return
    play('ring')
    const again = setInterval(() => play('ring'), 2500)
    return () => { clearInterval(again); stopRing() }
  }, [id, silent])
  return (
    <div className="on-page fixed top-4 left-1/2 z-40 flex w-max max-w-[min(560px,calc(100vw-24px))] -translate-x-1/2 flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-3.5 shadow-pop" role="alertdialog" aria-label={label}>
      <Avatar id={from.id} name={from.name} />
      <div className="min-w-0 flex-[1_1_190px] wrap-anywhere"><p>{title}</p>{reason && <p className="line-clamp-3 text-sm text-dim">{reason}</p>}</div>
      <div className="flex flex-wrap gap-2 max-sm:flex-1 max-sm:*:flex-1">{children}</div>
    </div>
  )
}
