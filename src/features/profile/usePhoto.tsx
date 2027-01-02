import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Member } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { fromCanvas, sendImage } from '../../lib/images.ts'
import { CropPhoto, usePhotoCrop } from '../../ui/CropPhoto.tsx'
import { Dialog } from '../../ui/Dialog.tsx'
import { Moving } from '../../ui/Moving.tsx'
import { ErrorText, Hint } from '../../ui/Text.tsx'
import { FaceDialog } from './FaceDialog.tsx'

/** Changing your photo. `parts` goes anywhere in the page: the file field and the dialogs. */
export function usePhoto(me: Member) {
  const picker = useRef<HTMLInputElement>(null)
  const { animation, setAnimation, photo, setPhoto, canvas, error, setError, reading, choose } = usePhotoCrop(`/api/avatars/${me.id}?v=${me.avatar}`, true)
  const [facing, setFacing] = useState(false)
  const parts = <>
    <input type="file" hidden ref={picker} accept="image/gif,image/png,image/jpeg,image/webp" aria-label="Foto de perfil"
      onChange={(e) => { const f = e.target.files?.[0]; if (f) choose(f); e.target.value = '' }} />
    <ErrorText className="px-(--pad)">{error}</ErrorText>
    {facing && createPortal(<FaceDialog id={me.id} onClose={() => setFacing(false)} />, document.body)}
    {animation && createPortal(
      <Dialog title="Foto de perfil animada" onClose={() => setAnimation(null)} onSave={() => sendImage(animation.file, '/me/avatar')}>
        <div className="m-auto aspect-square w-[min(100%,256px,34dvh)] overflow-hidden rounded-full [&>*]:size-full [&>*]:object-cover"><Moving src={animation.url} avatar /></div>
        <Hint>Se guardará el archivo completo. La foto se verá centrada, sin recorte manual ni zoom.</Hint>
      </Dialog>, document.body)}
    {photo && createPortal(
      <Dialog title="Ajustar foto de perfil" onClose={() => setPhoto(null)} onSave={async () => sendImage(await fromCanvas(canvas.current!), '/me/avatar')}>
        <CropPhoto image={photo} canvas={canvas} round />
      </Dialog>, document.body)}
  </>
  return { parts, reading, pick: () => picker.current!.click(), pickFace: () => setFacing(true), adjust: () => choose(),
    remove: () => api('/me/avatar', { method: 'DELETE' }).catch((e) => setError(messageOf(e))) }
}
