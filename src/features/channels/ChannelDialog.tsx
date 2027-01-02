// Making and editing a channel. The server checks every one of these permissions again.
import { useState } from 'react'
import { CHANNEL_MODES, type Category, type Channel, type ChannelMode, type Role } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { Check, Field, Fieldset, Select } from '../../ui/Field.tsx'
import { Hint } from '../../ui/Text.tsx'
import { Teams } from '../../ui/TeamPicker.tsx'

export function ChannelDialog({ channel, categoryId, categories, roles, led, type: asked = 'text', onMove, onClose }: {
  channel?: Channel | undefined; categoryId: string | null; categories: Category[]; roles: Role[]
  /** For a team leader: their teams. The channel is private, only for those, and can't be deleted. */
  led?: string[] | undefined
  /** What a new one starts as. */
  type?: Channel['type'] | undefined
  onMove: (channelId: string, categoryId: string | null) => Promise<unknown>; onClose: () => void
}) {
  const [type, setType] = useState(channel?.type ?? asked)
  const [mode, setMode] = useState(channel?.mode ?? 'open')
  const [isPrivate, setPrivate] = useState(!!led || !!channel?.private)
  return (
    <Dialog title={channel ? `Editar ${channel.name}` : 'Crear canal'} onClose={onClose}
      danger={!channel || led ? undefined : { label: 'Borrar canal', confirm: `¿Borrar "${channel.name}" con todo su contenido? No se puede deshacer.`,
        run: () => api('/channels/' + channel.id, { method: 'DELETE' }) }}
      onSave={async (data) => {
        const name = data.get('name'), category = led && channel ? channel.categoryId : String(data.get('category')) || null
        const access = { private: isPrivate, roles: data.getAll('roles'), purpose: data.get('purpose'), ...(type === 'text' && { mode: data.get('mode') }) }
        if (!channel) return api('/channels', { method: 'POST', body: { name, type, categoryId: category, ...access } })
        await api('/channels/' + channel.id, { method: 'PATCH', body: { name, ...access,
          ...(channel.type === 'voice' && { maxPeople: Number(data.get('maxPeople')), maxScreens: Number(data.get('maxScreens')) }) } })
        if (category !== channel.categoryId) await onMove(channel.id, category)
      }}>
      <Field label="Nombre del canal" name="name" defaultValue={channel?.name} maxLength={40} required autoFocus />
      <Field label="Para qué sirve (opcional)" name="purpose" defaultValue={channel?.purpose} maxLength={200} />
      {!channel && <Select label="Tipo" value={type} onChange={(e) => setType(e.target.value === 'voice' ? 'voice' : 'text')}>
        <option value="text">Texto</option><option value="voice">Voz y video</option>
      </Select>}
      <Select label="Categoría" name="category" defaultValue={channel ? channel.categoryId ?? '' : categoryId ?? ''} disabled={!!led && !!channel}>
        <option value="">Sin categoría</option>
        {categories.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </Select>
      {type === 'text' && <Select label="Quién puede escribir" name="mode" value={mode} onChange={(e) => setMode(e.target.value as ChannelMode)}>
        {(Object.keys(CHANNEL_MODES) as ChannelMode[]).map((m) => <option key={m} value={m}>{CHANNEL_MODES[m]}</option>)}
      </Select>}
      {type === 'text' && mode === 'announce' && <Hint className="-mt-2">Solo escribe quien lo administra. Avisa a todos, y cada persona pulsa «Enterado».</Hint>}
      {channel?.type === 'voice' && <div className="grid grid-cols-2 items-end gap-2.5">
        <Field label="Máximo de personas" name="maxPeople" type="number" min={2} max={100} defaultValue={channel.maxPeople} required />
        <Field label="Pantallas a la vez" name="maxScreens" type="number" min={0} max={10} defaultValue={channel.maxScreens} required />
      </div>}
      <Check checked={isPrivate} disabled={!!led} onChange={(e) => setPrivate(e.target.checked)}>Canal privado</Check>
      {isPrivate && <Fieldset legend="Equipos con acceso (los administradores siempre entran)">
        <Teams roles={led ? roles.filter((r) => led.includes(r.id)) : roles} selected={channel?.roles ?? (led?.length === 1 ? led : [])} /></Fieldset>}
    </Dialog>
  )
}
