// Calling everyone in a channel: asking for the reason, and what rings for the rest.
import type { Channel, Message } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import { Button } from '../../ui/Button.tsx'
import { Dialog } from '../../ui/Dialog.tsx'
import { Check, Field } from '../../ui/Field.tsx'
import { Icon } from '../../ui/Icon.tsx'
import { Hint } from '../../ui/Text.tsx'
import { Ringing } from './Ringing.tsx'

export function CallAllDialog({ channel, onCalled, onClose }: { channel: Channel; onCalled: (room: Channel) => void; onClose: () => void }) {
  return (
    <Dialog title={`Llamar a todos en ${channel.name}`} saveLabel="Llamar" onClose={onClose} onSave={async (data) => {
      const { room } = await api<{ room: Channel }>(`/channels/${channel.id}/call`, { method: 'POST', body: { reason: data.get('reason'), urgent: data.get('urgent') === 'on' } })
      onCalled(room)
    }}>
      <Field label="¿Para qué?" name="reason" required maxLength={200} autoFocus placeholder="Revisar la entrega de hoy" />
      <Check name="urgent">Es urgente: suena también a quien está en concentración</Check>
      <Hint>Le suena a quien está disponible. Quien está en otra llamada recibe un aviso, y «No molestar» no suena nunca.</Hint>
    </Dialog>
  )
}

export function CallAllRinging({ message, channel, urgent, onJoin, onIgnore }: { message: Message; channel: string; urgent: boolean; onJoin: () => void; onIgnore: () => void }) {
  return (
    <Ringing id={String(message.id)} from={{ id: message.userId, name: message.author }} label={`${message.author} llama a todos`} reason={message.text}
      title={<><strong className="font-semibold">{message.author}</strong> llama a todos en {channel}{urgent && <strong className="font-semibold text-bad"> · Urgente</strong>}</>}>
      <Button size="sm" look="primary" onClick={onJoin}><Icon name="phone" size={16} />Unirme</Button>
      <Button size="sm" onClick={onIgnore}>Ahora no</Button>
    </Ringing>
  )
}
