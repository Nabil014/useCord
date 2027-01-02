import type { Channel } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { Field } from '../../ui/Field.tsx'

/** What is going on in a voice room. */
export function TopicDialog({ room, topic, onClose }: { room: Channel; topic: string; onClose: () => void }) {
  return (
    <Dialog title={`Estado de ${room.name}`} onClose={onClose} onSave={(data) => api(`/voice/${room.id}/status`, { method: 'PUT', body: { status: data.get('status') } })}>
      <Field label="¿Qué está pasando en la sala?" name="status" defaultValue={topic} maxLength={60} autoFocus
        hint="Lo ve quien puede ver la sala. Se borra cuando queda vacía; déjalo en blanco para quitarlo." />
    </Dialog>
  )
}
