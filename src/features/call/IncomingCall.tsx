import { useEffect } from 'react'
import type { Channel } from '../../../shared/schema.ts'
import { play, stopRing } from '../../lib/sounds.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { Button } from '../../ui/Button.tsx'
import { Icon } from '../../ui/Icon.tsx'

export function IncomingCall({ from, onAnswer, onIgnore, silent }: { silent: boolean; from: Channel; onAnswer: () => void; onIgnore: () => void }) {
  useEffect(() => {
    if (silent) return
    play('ring')
    const again = setInterval(() => play('ring'), 2500)
    return () => { clearInterval(again); stopRing() }
  }, [from.id, silent])
  return (
    <div className="on-page fixed top-4 left-1/2 z-40 flex w-max max-w-[calc(100vw-24px)] -translate-x-1/2 flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-3.5 shadow-pop" role="alertdialog" aria-label={`Llamada de ${from.name}`}>
      <Avatar id={from.peer!} name={from.name} />
      <span className="min-w-0 wrap-anywhere"><strong className="font-semibold">{from.name}</strong> te está llamando</span>
      <span className="flex gap-2"><Button size="sm" look="primary" onClick={onAnswer}><Icon name="phone" size={16} />Contestar</Button>
        <Button size="sm" onClick={onIgnore}>Ignorar</Button></span>
    </div>
  )
}
