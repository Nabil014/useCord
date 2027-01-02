// Your profile and the security of your account.
import { useEffect, useRef, useState } from 'react'
import { AVAILABILITY, type Me, type Member } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import { play, setSounds, soundsOn } from '../../lib/sounds.ts'
import { Icon } from '../../ui/Icon.tsx'
import { Password } from '../../ui/Password.tsx'
import { Section } from '../../ui/Section.tsx'
import { Identity, themeOf, usePhoto } from '../profile/index.ts'
import type { Push } from '../push/index.ts'
import { Notices } from './Notices.tsx'
import { TwoStep } from './TwoStep.tsx'

/** Your card as others see it, with what changes your photo. The rest is in the profile editor. */
function Photo({ me, onStyle }: { me: Member; onStyle: () => void }) {
  const theme = themeOf(me)
  const { parts, reading, pick, adjust, remove } = usePhoto(me)
  return (
    <div className={'photo' + theme.className} style={theme.style}>
      <Identity member={me} />
      <div className="images">
        <button type="button" className="primary" onClick={onStyle}>Personalizar perfil</button>
        <button type="button" disabled={reading} onClick={pick}>Cambiar foto</button>
        {!!me.avatar && <>
          <button type="button" disabled={reading} onClick={adjust}>Ajustar foto</button>
          <button type="button" disabled={reading} onClick={remove}>Quitar foto</button>
        </>}
      </div>
      {parts}
    </div>
  )
}

export function AccountDialog({ me, push, account, onStyle, onSignOut, onClose }: { me: Member; push: Push; account: Me['user']; onStyle: () => void; onSignOut: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current!.showModal() }, [])
  const [sounds, setOn] = useState(soundsOn)
  const go = (title: string) => ref.current!.querySelector(`[aria-label="${title}"]`)?.scrollIntoView({ block: 'start' })
  return (
    <dialog ref={ref} className="account" onClose={onClose} aria-label="Mi cuenta">
      <div className="sections">
        <strong>Ajustes</strong>
        {['Perfil', 'Sonidos', 'Avisos', ...(account.google ? [] : ['Contraseña']), 'Verificación en dos pasos'].map((title) => <button key={title} type="button" onClick={() => go(title)}>{title}</button>)}
      </div>
      <div className="settings">
      <h2>Mi cuenta</h2>
      {account.email && <p className="hint" style={{ overflowWrap: 'anywhere' }}>{account.google ? 'Google' : 'Correo privado'} · {account.email}</p>}
      <Photo me={me} onStyle={onStyle} />
      <Section title="Perfil" submit="Guardar perfil" done="Perfil guardado."
        onSubmit={(data) => api('/me', { method: 'PATCH', body: { name: data.get('name'), status: data.get('status'), availability: data.get('availability') } })}>
        <label>Nombre<input name="name" defaultValue={me.name} required maxLength={32} autoComplete="username" /></label>
        <label>Estado<select name="availability" aria-label="Estado" defaultValue={me.availability}>
          {Object.entries(AVAILABILITY).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        <label>Mensaje de estado<input name="status" defaultValue={me.status} maxLength={80} placeholder="En qué estás" /></label>
        <p className="hint">Con «No molestar» no suenan ni avisan las menciones, los mensajes privados ni las llamadas.</p>
      </Section>
      <div className="sounds" role="group" aria-label="Sonidos"><h3>Sonidos</h3><label className="check"><input type="checkbox" checked={sounds} onChange={(e) => { setSounds(e.target.checked); setOn(e.target.checked); play('join') }} />Sonidos en este navegador</label></div>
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
      <button type="button" className="sign-out" onClick={onSignOut}><Icon name="leave" />Cerrar sesión</button>
      </div>
      <button type="button" className="close" aria-label="Cerrar" title="Cerrar" onClick={onClose}><Icon name="close" /></button>
    </dialog>
  )
}
