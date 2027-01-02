import type { Task } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { Field } from '../../ui/Field.tsx'

/** Something you have to do: a new one, or one to change. */
export function TaskDialog({ task, onClose }: { task?: Task | undefined; onClose: () => void }) {
  return (
    <Dialog title={task ? 'Editar pendiente' : 'Añadir pendiente'} saveLabel={task ? 'Guardar' : 'Añadir'} onClose={onClose}
      onSave={(data) => api(task ? '/tasks/' + task.id : '/tasks', { method: task ? 'PATCH' : 'POST', body: { text: data.get('text'), due: data.get('due') || null } })}
      danger={task && { label: 'Borrar', confirm: '¿Borrar este pendiente?', run: () => api('/tasks/' + task.id, { method: 'DELETE' }) }}>
      <Field label="¿Qué hay que hacer?" name="text" defaultValue={task?.text} required maxLength={300} autoFocus />
      <Field label="Para cuándo (opcional)" name="due" type="date" defaultValue={task?.due ?? ''} hint="El día que vence, tu equipo lo ve en «Mi equipo»." />
    </Dialog>
  )
}
