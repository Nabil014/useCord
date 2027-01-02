import { useEffect, type ReactNode } from 'react'
import { play, stopRing } from '../../lib/sounds.ts'
import { Avatar } from '../../ui/Avatar.tsx'

/** Someone calls: who, why and what you can answer. It rings until it is taken away, only once, or with the sound of a message. It goes over the short notices. */
export function Ringing({ id, from, label, title, reason, sound = 'ring', children }: {
  /** Another call starts ringing again. */
  id: string; from: { id: string; name: string }; label: string; title: ReactNode; reason?: string | undefined; sound?: 'ring' | 'once' | 'discreet' | 'none'; children: ReactNode
}) {
  useEffect(() => {
    if (sound === 'none') return
    play(sound === 'discreet' ? 'message' : 'ring')
    const again = sound === 'ring' ? setInterval(() => play('ring'), 2500) : undefined
    return () => { clearInterval(again); stopRing() }
  }, [id, sound])
  return (
    <div className="on-page fixed top-4 left-1/2 z-[1000000000] flex w-max max-w-[min(620px,calc(100vw-24px))] -translate-x-1/2 flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-3.5 shadow-pop" role="alertdialog" aria-label={label}>
      <Avatar id={from.id} name={from.name} />
      <div className="min-w-0 flex-[1_1_190px] wrap-anywhere"><p>{title}</p>{reason && <p className="line-clamp-3 text-sm text-dim">{reason}</p>}</div>
      <div className="flex flex-wrap gap-2 max-sm:grid max-sm:basis-full max-sm:grid-cols-2">{children}</div>
    </div>
  )
}
