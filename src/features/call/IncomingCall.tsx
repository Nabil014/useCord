import type { Channel } from '../../../shared/schema.ts'
import { Button } from '../../ui/Button.tsx'
import { Icon } from '../../ui/Icon.tsx'
import { Ringing } from './Ringing.tsx'

export function IncomingCall({ from, onAnswer, onIgnore, silent }: { silent: boolean; from: Channel; onAnswer: () => void; onIgnore: () => void }) {
  return (
    <Ringing id={from.id} from={{ id: from.peer!, name: from.name }} label={`Llamada de ${from.name}`} title={<><strong className="font-semibold">{from.name}</strong> te está llamando</>} silent={silent}>
      <Button size="sm" look="primary" onClick={onAnswer}><Icon name="phone" size={16} />Contestar</Button>
      <Button size="sm" onClick={onIgnore}>Ignorar</Button>
    </Ringing>
  )
}
