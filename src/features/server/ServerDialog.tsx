import type { ServerProfile, Theme } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import { Button } from '../../ui/Button.tsx'
import { CropPhoto, usePhotoCrop } from '../../ui/CropPhoto.tsx'
import { Dialog } from '../../ui/Dialog.tsx'
import { Field, FileField } from '../../ui/Field.tsx'
import { ErrorText } from '../../ui/Text.tsx'
import { ThemePicker } from './Theme.tsx'

/** Picking a theme shows it on the whole page; it only stays if it is saved. */
export function ServerDialog({ server, theme, onTheme, onSaved, onClose }: {
  server: ServerProfile; theme: Theme; onTheme: (theme: Theme) => void; onSaved: (server: ServerProfile) => void; onClose: () => void
}) {
  const current = `/api/server/avatar?v=${server.avatar}`
  const { photo, setPhoto, canvas, version, error, reading, choose } = usePhotoCrop(current)
  return (
    <Dialog title="Editar servidor" size="xl" onClose={onClose} onSave={async (data) => {
      if (reading) throw new Error('Espera a que se cargue la foto.')
      const encoded = photo ? canvas.current!.toDataURL('image/webp', .85).split(',')[1] : photo
      onSaved(await api<ServerProfile>('/server', { method: 'PATCH', body: { name: data.get('name'), photo: encoded, theme } }))
    }}>
      <Field label="Nombre del servidor" name="name" required maxLength={40} defaultValue={server.name} />
      <FileField label="Foto del servidor" disabled={reading} accept="image/png,image/jpeg,image/webp"
        onChange={(e) => { const file = e.target.files?.[0]; if (file) choose(file); e.target.value = '' }} />
      <ErrorText>{error}</ErrorText>
      {photo && <CropPhoto key={version} image={photo} canvas={canvas} />}
      {(photo || (photo === undefined && !!server.avatar)) && <div className="flex flex-wrap items-center justify-center gap-2">
        {!photo && <>
          <img className="size-11 rounded-lg object-cover" src={current} alt="Foto del servidor" />
          <Button size="sm" disabled={reading} onClick={() => choose()}>Ajustar foto</Button>
        </>}
        <Button size="sm" disabled={reading} onClick={() => setPhoto(null)}>Quitar foto</Button>
      </div>}
      <ThemePicker value={theme} onChange={onTheme} />
    </Dialog>
  )
}
