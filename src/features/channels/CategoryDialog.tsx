import type { Category } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { Field } from '../../ui/Field.tsx'

export function CategoryDialog({ category, onClose }: { category?: Category | undefined; onClose: () => void }) {
  return (
    <Dialog title={category ? `Editar ${category.name}` : 'Crear categoría'} onClose={onClose}
      danger={category && { label: 'Borrar categoría', confirm: `¿Borrar la categoría "${category.name}"? Sus canales se conservan.`,
        run: () => api('/categories/' + category.id, { method: 'DELETE' }) }}
      onSave={(data) => api('/categories' + (category ? '/' + category.id : ''), { method: category ? 'PATCH' : 'POST', body: { name: data.get('name') } })}>
      <Field label="Nombre de la categoría" name="name" defaultValue={category?.name} maxLength={40} required autoFocus />
    </Dialog>
  )
}
