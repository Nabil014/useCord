import type { Channel } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { Check, Field } from '../../ui/Field.tsx'
import { Hint } from '../../ui/Text.tsx'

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
