// Your profile and the security of your account, and the administrators' log.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { AVAILABILITY, type LogEntry, type Member } from '../shared/schema.ts'
import { Dialog } from './Admin.tsx'
import { api, messageOf } from './api.ts'
import { time } from './Message.tsx'
import { Icon } from './Icon.tsx'
import { Password } from './Password.tsx'
import { Avatar, personStyle } from './Person.tsx'
import { play, setSounds, soundsOn } from './sounds.ts'

/** A form of its own inside the dialog, with its own result message. */
export function Section({ title, submit, done, onSubmit, children }: {
  title: string; submit: string; done: string; onSubmit: (data: FormData, form: HTMLFormElement) => Promise<unknown>; children: ReactNode
}) {
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    setBusy(true); setMessage(null)
    try {
      await onSubmit(new FormData(form), form)
      if (done) setMessage({ text: done })
    } catch (err) { setMessage({ text: messageOf(err), bad: true }) }
    setBusy(false)
  }
  return (
    <form onSubmit={send} aria-label={title}>
      <h3>{title}</h3>
      {children}
      {message && <p className={message.bad ? 'error' : 'ok'} role={message.bad ? 'alert' : 'status'}>{message.text}</p>}
      <button className="primary" disabled={busy}>{submit}</button>
    </form>
  )
}

/** Cropped to a small square here, so a phone photo doesn't travel whole. */
async function square(file: File) {
  const image = await createImageBitmap(file)
  const side = Math.min(image.width, image.height)
  const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 256 })
  canvas.getContext('2d')!.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 256, 256)
  return new Promise<Blob>((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('No se pudo leer la foto.'))), 'image/webp', .85))
}

export function Photo({ me }: { me: Member }) {
  const [error, setError] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  const upload = async (file: File) => {
    setError('')
    try {
      const res = await fetch('/api/me/avatar', { method: 'PUT', body: await square(file) })
      if (!res.ok) throw new Error((await res.json()).error)
    } catch (e) { setError(e instanceof DOMException ? 'Ese archivo no es una imagen.' : messageOf(e)) }
  }
  return (
    <div className="photo" style={personStyle(me.id)}>
      <Avatar id={me.id} name={me.name} />
      <strong>{me.name}</strong>
      <button type="button" onClick={() => picker.current!.click()}>Cambiar foto</button>
      {!!me.avatar && <button type="button" onClick={() => api('/me/avatar', { method: 'DELETE' }).catch((e) => setError(messageOf(e)))}>Quitar</button>}
      <input type="file" hidden ref={picker} accept="image/png,image/jpeg,image/webp" aria-label="Foto de perfil"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = '' }} />
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}

function TwoStep({ on }: { on: boolean }) {
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null)
  const [codes, setCodes] = useState<string[] | null>(null)
  if (codes) {
    return (
      <div className="codes">
        <h3>Guarda estos códigos</h3>
        <p className="hint">Cada uno sirve una vez, si pierdes el teléfono. No se vuelven a mostrar.</p>
        <ul aria-label="Códigos de respaldo">{codes.map((c) => <li key={c}><code>{c}</code></li>)}</ul>
        <button type="button" onClick={() => setCodes(null)}>Ya los guardé</button>
      </div>
    )
  }
  if (on) {
    return (
      <Section key="off" title="Verificación en dos pasos" submit="Desactivar dos pasos" done=""
        onSubmit={(data) => api('/me/2fa/disable', { method: 'POST', body: { password: data.get('password') } })}>
        <p className="ok">Activada.</p>
        <Password label="Contraseña actual" name="password" autoComplete="current-password" required />
      </Section>
    )
  }
  return setup ? (
    <Section key="code" title="Verificación en dos pasos" submit="Activar" done="" onSubmit={async (data) => {
      const got = await api<{ codes: string[] }>('/me/2fa/enable', { method: 'POST', body: { code: data.get('code') } })
      setSetup(null)
      setCodes(got.codes)
    }}>
      <p className="hint">En tu aplicación de autenticación, añade una cuenta con esta clave. <a href={setup.uri}>Abrir en la aplicación</a></p>
      <code className="secret">{setup.secret.match(/.{4}/g)!.join(' ')}</code>
      <label>Código de 6 cifras<input name="code" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} /></label>
    </Section>
  ) : (
    <Section key="start" title="Verificación en dos pasos" submit="Configurar" done="" onSubmit={async (data) =>
      setSetup(await api('/me/2fa/setup', { method: 'POST', body: { password: data.get('password') } }))}>
      <Password label="Contraseña actual" name="password" autoComplete="current-password" required />
    </Section>
  )
}

export function AccountDialog({ me, onClose }: { me: Member; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current!.showModal() }, [])
  const [sounds, setOn] = useState(soundsOn)
  const go = (title: string) => ref.current!.querySelector(`[aria-label="${title}"]`)?.scrollIntoView({ block: 'start' })
  return (
    <dialog ref={ref} className="account" onClose={onClose} aria-label="Mi cuenta">
      <div className="sections">
        <strong>Ajustes</strong>
        {['Perfil', 'Sonidos', 'Contraseña', 'Verificación en dos pasos'].map((title) => <button key={title} type="button" onClick={() => go(title)}>{title}</button>)}
      </div>
      <div className="settings">
      <h2>Mi cuenta</h2>
      <Photo me={me} />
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
      <Section title="Contraseña" submit="Cambiar contraseña" done="Contraseña cambiada. Se cerraron tus otras sesiones."
        onSubmit={async (data, form) => {
          await api('/me/password', { method: 'POST', body: { current: data.get('current'), next: data.get('next') } })
          form.reset()
        }}>
        <Password label="Contraseña actual" name="current" autoComplete="current-password" required />
        <Password label="Contraseña nueva" name="next" autoComplete="new-password" required minLength={8} />
      </Section>
      <TwoStep on={!!me.twoStep} />
      </div>
      <button type="button" className="close" aria-label="Cerrar" title="Cerrar" onClick={onClose}><Icon name="close" /></button>
    </dialog>
  )
}

export function LogDialog({ onClose }: { onClose: () => void }) {
  const [entries, setEntries] = useState<LogEntry[]>([])
  const [more, setMore] = useState(false)
  const [error, setError] = useState('')
  const load = (before?: number) => api<LogEntry[]>('/audit' + (before ? `?before=${before}` : '')).then((list) => {
    setEntries((l) => (before ? [...l, ...list] : list))
    setMore(list.length === 100)
  }, (e) => setError(messageOf(e)))
  useEffect(() => { load() }, [])
  return (
    <Dialog title="Registro de administración" onClose={onClose}>
      {error && <p className="error" role="alert">{error}</p>}
      <ul>{entries.map((e) => (
        <li key={e.id} className="entry"><span><strong>{e.actor}</strong> · {e.action}{e.target && `: ${e.target}`}</span><small>{time.format(e.created)}</small></li>
      ))}</ul>
      {more && <button type="button" onClick={() => load(entries.at(-1)!.id)}>Ver anteriores</button>}
    </Dialog>
  )
}
