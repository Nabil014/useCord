// Your profile and the security of your account.
import { useEffect, useRef, useState } from 'react'
import { AVAILABILITY, type Me, type Member } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import { play, setSounds, soundsOn } from '../../lib/sounds.ts'
import { Icon } from '../../ui/Icon.tsx'
import { Button, IconButton } from '../../ui/Button.tsx'
import { Check, Field, Password, Select } from '../../ui/Field.tsx'
import { part, Section } from '../../ui/Section.tsx'
import { Hint } from '../../ui/Text.tsx'
import { Identity, themeOf, usePhoto } from '../profile/index.ts'
import type { Push } from '../push/index.ts'
import { Notices } from './Notices.tsx'
import { TwoStep } from './TwoStep.tsx'

/** Your card as others see it, with what changes your photo. The rest is in the profile editor. */
function Photo({ me, onStyle }: { me: Member; onStyle: () => void }) {
  const theme = themeOf(me)
  const { parts, reading, pick, pickFace, adjust, remove } = usePhoto(me)
  return (
    <div className={'photo mt-5 grid gap-3.5 overflow-hidden rounded-xl pb-4.5' + theme.className} style={theme.style}>
      <Identity member={me} />
      <div className="flex flex-wrap gap-2.5 px-(--pad)">
        <Button look="primary" onClick={onStyle}>Personalizar perfil</Button>
        <Button disabled={reading} onClick={pick}>Cambiar foto</Button>
        <Button onClick={pickFace}>Elegir avatar</Button>
        {!!me.avatar && <>
          <Button disabled={reading} onClick={adjust}>Ajustar foto</Button>
          <Button disabled={reading} onClick={remove}>Quitar foto</Button>
        </>}
      </div>
      {parts}
    </div>
  )
}

/** It fills the screen, like a page of settings. */
export function AccountDialog({ me, push, account, onStyle, onSignOut, onClose }: { me: Member; push: Push; account: Me['user']; onStyle: () => void; onSignOut: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current!.showModal() }, [])
  const [sounds, setOn] = useState(soundsOn)
  const go = (title: string) => ref.current!.querySelector(`[aria-label="${title}"]`)?.scrollIntoView({ block: 'start' })
  return (
    <dialog ref={ref} data-slot="modal" onClose={onClose} aria-label="Mi cuenta"
      className="m-0 h-dvh max-h-none w-screen max-w-none items-start overflow-y-auto bg-surface p-0 text-ink open:grid md:grid-cols-[minmax(230px,1fr)_minmax(0,660px)_minmax(80px,1fr)] max-md:grid-cols-[minmax(0,1fr)_auto]">
      <div className="sticky top-0 grid h-dvh content-start justify-items-end gap-0.5 bg-side px-3 pt-14 max-md:hidden">
        <strong className="w-52 px-2.5 pb-1.5 text-sm font-semibold text-dim">Ajustes</strong>
        {['Perfil', 'Sonidos', 'Avisos', ...(account.google ? [] : ['Contraseña']), 'Verificación en dos pasos'].map((title) =>
          <button key={title} data-slot="button" type="button" className="min-h-9 w-52 rounded-md px-2.5 text-left font-medium text-dim transition-colors hover:bg-raised hover:text-ink" onClick={() => go(title)}>{title}</button>)}
      </div>
      <div className="pt-14 pb-15 pl-10 max-md:pt-4.5 max-md:pb-10 max-md:pl-4 [&>.photo+form]:mt-0 [&>.photo+form]:border-0">
      <h2 className="text-xl font-bold">Mi cuenta</h2>
      {account.email && <Hint className="wrap-anywhere">{account.google ? 'Google' : 'Correo privado'} · {account.email}</Hint>}
      <Photo me={me} onStyle={onStyle} />
      <Section title="Perfil" submit="Guardar perfil" done="Perfil guardado."
        onSubmit={(data) => api('/me', { method: 'PATCH', body: { name: data.get('name'), status: data.get('status'), availability: data.get('availability') } })}>
        <Field label="Nombre" name="name" defaultValue={me.name} required maxLength={32} autoComplete="username" />
        <Select label="Estado" name="availability" aria-label="Estado" defaultValue={me.availability}>
          {Object.entries(AVAILABILITY).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </Select>
        <Field label="Mensaje de estado" name="status" defaultValue={me.status} maxLength={80} placeholder="En qué estás" />
        <Hint>Con «No molestar» no suenan ni avisan las menciones, los mensajes privados ni las llamadas.</Hint>
      </Section>
      <div className={part} role="group" aria-label="Sonidos"><h3 className="text-lg font-bold">Sonidos</h3>
        <Check checked={sounds} onChange={(e) => { setSounds(e.target.checked); setOn(e.target.checked); play('join') }}>Sonidos en este navegador</Check></div>
      <Notices push={push} />
      {!account.google && <Section title="Contraseña" submit="Cambiar contraseña" done="Contraseña cambiada. Se cerraron tus otras sesiones."
        onSubmit={async (data, form) => {
          await api('/me/password', { method: 'POST', body: { current: data.get('current'), next: data.get('next') } })
          form.reset()
        }}>
        <Password label="Contraseña actual" name="current" autoComplete="current-password" required />
        <Password label="Contraseña nueva" name="next" autoComplete="new-password" required minLength={8} />
      </Section>}
      <TwoStep google={account.google} on={!!me.twoStep} />
      <Button className="mt-7 text-bad" onClick={onSignOut}><Icon name="leave" />Cerrar sesión</Button>
      </div>
      <IconButton icon="close" label="Cerrar" className="sticky top-14 ml-6 size-11 rounded-full border border-field bg-surface max-md:top-3 max-md:mx-3 max-md:mt-3" onClick={onClose} />
    </dialog>
  )
}
