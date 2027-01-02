import { useEffect } from 'react'
import type { Channel } from '../../../shared/schema.ts'
import { play, stopRing } from '../../lib/sounds.ts'
import { Avatar } from '../../ui/Avatar.tsx'

export function IncomingCall({ from, onAnswer, onIgnore, silent }: { silent: boolean; from: Channel; onAnswer: () => void; onIgnore: () => void }) {
  useEffect(() => {
    if (silent) return
    play('ring')
    const again = setInterval(() => play('ring'), 2500)
    return () => { clearInterval(again); stopRing() }
  }, [from.id, silent])
  return (
    <div className="incoming" role="alertdialog" aria-label={`Llamada de ${from.name}`}>
      <Avatar id={from.peer!} name={from.name} />
      <span><strong>{from.name}</strong> te está llamando</span>
      <button className="primary" onClick={onAnswer}>Contestar</button>
      <button onClick={onIgnore}>Ignorar</button>
    </div>
  )
}
