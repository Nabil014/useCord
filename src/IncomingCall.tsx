import type { Channel } from '../shared/schema.ts'
import { Avatar } from './Person.tsx'

export function IncomingCall({ from, onAnswer, onIgnore }: { from: Channel; onAnswer: () => void; onIgnore: () => void }) {
  return (
    <div className="incoming" role="alertdialog" aria-label={`Llamada de ${from.name}`}>
      <Avatar id={from.peer!} name={from.name} />
      <span><strong>{from.name}</strong> te está llamando</span>
      <button className="primary" onClick={onAnswer}>Contestar</button>
      <button onClick={onIgnore}>Ignorar</button>
    </div>
  )
}
