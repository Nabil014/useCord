// The small card over your name: what you change often, without opening the settings.
import { useEffect, useRef, useState } from 'react'
import { AVAILABILITY } from '../shared/schema.ts'
import type { Member } from '../shared/schema.ts'
import { Photo, Section } from './Account.tsx'
import { api, messageOf } from './api.ts'
import { Icon } from './Icon.tsx'

export function ProfileDialog({ me, onSettings, onClose }: { me: Member; onSettings: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current!.showModal() }, [])
  const [error, setError] = useState('')
  const save = (body: object) => api('/me', { method: 'PATCH', body: { name: me.name, status: me.status, ...body } })
  return (
    <dialog ref={ref} className="mini" onClose={onClose} aria-label="Mi perfil" onClick={(e) => {
      const box = ref.current!.getBoundingClientRect() // A click on the backdrop closes it.
      if (e.target === ref.current && (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)) onClose()
    }}>
      <Photo me={me} />
      <label>Estado<select aria-label="Estado" value={me.availability} onChange={(e) => {
        setError('')
        save({ availability: e.target.value }).catch((err) => setError(messageOf(err)))
      }}>
        {Object.entries(AVAILABILITY).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>
      {error && <p className="error" role="alert">{error}</p>}
      <Section title="Sobre ti" submit="Guardar" done="Guardado." onSubmit={(data) => save({ name: data.get('name'), status: data.get('status') })}>
        <label>Nombre<input name="name" defaultValue={me.name} required maxLength={32} autoComplete="username" /></label>
        <label>Mensaje de estado<input name="status" defaultValue={me.status} maxLength={80} placeholder="En qué estás" /></label>
      </Section>
      <div className="actions">
        <button type="button" onClick={onSettings}><Icon name="settings" size={16} /> Todos los ajustes</button>
        <button type="button" onClick={onClose}>Cerrar</button>
      </div>
    </dialog>
  )
}
