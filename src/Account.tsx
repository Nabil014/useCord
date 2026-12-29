// Your profile and the security of your account, and the administrators' log.
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { animatedImage, AVAILABILITY, MAX_ANIMATED_AVATAR_MB, type Me, type ServerProfile, type Theme, type LogEntry, type Member } from '../shared/schema.ts'
import { GoogleButton } from './GoogleButton.tsx'
import { Dialog } from './Admin.tsx'
import { api, messageOf } from './api.ts'
import { time } from './Message.tsx'
import { Icon } from './Icon.tsx'
import { Password } from './Password.tsx'
import { Identity, Moving, themeOf } from './Person.tsx'
import { ThemePicker } from './Theme.tsx'
import type { Push } from './push.ts'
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

/** What the canvas shows is what gets saved, at `width` × `height`. */
export function CropPhoto({ image, canvas, round = false, width = 256, height = 256 }: { round?: boolean; width?: number; height?: number; image: ImageBitmap; canvas: React.RefObject<HTMLCanvasElement | null> }) {
  const center = { x: image.width / 2, y: image.height / 2 }
  const [position, setPosition] = useState(center)
  const [zoom, setZoom] = useState(100)
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  // The part of the image in view, as wide and tall as fits in it.
  const fit = Math.min(image.width, image.height * width / height)
  const viewWidth = fit * 100 / zoom, viewHeight = viewWidth * height / width
  const clamp = (n: number, size: number, view: number) => Math.max(view / 2, Math.min(size - view / 2, n))
  const move = (dx: number, dy: number) => setPosition(p => ({
    x: clamp(p.x - dx, image.width, viewWidth), y: clamp(p.y - dy, image.height, viewHeight),
  }))

  useLayoutEffect(() => {
    const ctx = canvas.current!.getContext('2d')!
    ctx.clearRect(0, 0, width, height)
    ctx.drawImage(image, position.x - viewWidth / 2, position.y - viewHeight / 2, viewWidth, viewHeight, 0, 0, width, height)
  }, [canvas, image, position, viewWidth, viewHeight, width, height])

  return (
    <div className="crop">
      <canvas className={round ? 'round' : width > height ? 'wide' : undefined} ref={canvas} width={width} height={height} tabIndex={0} aria-label="Recorte de la imagen" aria-describedby="crop-help"
        onPointerDown={e => {
          if (!e.isPrimary || e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
        }}
        onLostPointerCapture={() => { drag.current = null }}
        onPointerMove={e => {
          const last = drag.current
          if (!last || last.id !== e.pointerId) return
          const scale = viewWidth / e.currentTarget.getBoundingClientRect().width
          move((e.clientX - last.x) * scale, (e.clientY - last.y) * scale)
          last.x = e.clientX
          last.y = e.clientY
        }}
        onKeyDown={e => {
          const step = viewWidth / 50
          if (e.key === 'ArrowLeft') move(-step, 0)
          else if (e.key === 'ArrowRight') move(step, 0)
          else if (e.key === 'ArrowUp') move(0, -step)
          else if (e.key === 'ArrowDown') move(0, step)
          else return
          e.preventDefault()
        }} />
      <small id="crop-help">Arrastra la imagen o usa las flechas para moverla.</small>
      <label>Zoom · {zoom} %
        <input type="range" min={100} max={400} value={zoom} aria-label="Zoom" aria-valuetext={zoom + ' %'}
          onChange={e => {
            const next = e.target.valueAsNumber
            const view = fit * 100 / next
            setPosition({ x: clamp(position.x, image.width, view), y: clamp(position.y, image.height, view * height / width) })
            setZoom(next)
          }} />
      </label>
      <button type="button" onClick={() => { setPosition(center); setZoom(100) }}>Restablecer recorte</button>
    </div>
  )
}

export async function moves(file: Blob) {
  return animatedImage(new Uint8Array(await file.slice(0, 21).arrayBuffer()))
}

export function usePhotoCrop(current: string, preserveAnimation = false) {
  const [animation, setAnimation] = useState<{ file: Blob; url: string } | null>(null)
  useEffect(() => () => { if (animation) URL.revokeObjectURL(animation.url) }, [animation])
  const [photo, setPhoto] = useState<ImageBitmap | null>()
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  const [version, setVersion] = useState(0)
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => () => photo?.close(), [photo])
  const choose = async (file?: File) => {
    setReading(true)
    setError('')
    try {
      const source = file ?? await (await fetch(current)).blob()
      if (preserveAnimation && await moves(source)) {
        if (!file) return setError('La foto animada se muestra centrada y no se puede ajustar.')
        if (file.size > MAX_ANIMATED_AVATAR_MB * 1048576) return setError(`La foto animada admite hasta ${MAX_ANIMATED_AVATAR_MB} MB.`)
        const frame = await createImageBitmap(file)
        frame.close()
        setAnimation({ file, url: URL.createObjectURL(file) })
        return
      }
      setPhoto(await createImageBitmap(source))
      setVersion(v => v + 1)
    } catch { setError('No se pudo leer la imagen. Elige otra foto.') }
    finally { setReading(false) }
  }
  return { animation, setAnimation, photo, setPhoto, canvas, version, error, setError, reading, choose }
}

/** Picking a theme shows it on the whole page; it only stays if it is saved. */
export function ServerDialog({ server, theme, onTheme, onSaved, onClose }: {
  server: ServerProfile; theme: Theme; onTheme: (theme: Theme) => void; onSaved: (server: ServerProfile) => void; onClose: () => void
}) {
  const current = `/api/server/avatar?v=${server.avatar}`
  const { photo, setPhoto, canvas, version, error, reading, choose } = usePhotoCrop(current)
  return (
    <Dialog title="Editar servidor" onClose={onClose} onSave={async (data) => {
      if (reading) throw new Error('Espera a que se cargue la foto.')
      const encoded = photo ? canvas.current!.toDataURL('image/webp', .85).split(',')[1] : photo
      onSaved(await api<ServerProfile>('/server', { method: 'PATCH', body: { name: data.get('name'), photo: encoded, theme } }))
    }}>
      <label>Nombre del servidor<input name="name" required maxLength={40} defaultValue={server.name} /></label>
      <label className="server-file">Foto del servidor<input type="file" disabled={reading} accept="image/png,image/jpeg,image/webp"
        onChange={(e) => { const file = e.target.files?.[0]; if (file) choose(file); e.target.value = '' }} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      {photo && <CropPhoto key={version} image={photo} canvas={canvas} />}
      {(photo || (photo === undefined && !!server.avatar)) && <div className="row server-photo">
        {!photo && <>
          <img className="avatar" src={current} alt="Foto del servidor" />
          <button type="button" disabled={reading} onClick={() => choose()}>Ajustar foto</button>
        </>}
        <button type="button" disabled={reading} onClick={() => setPhoto(null)}>Quitar foto</button>
      </div>}
      <ThemePicker value={theme} onChange={onTheme} />
    </Dialog>
  )
}

export async function sendImage(body: Blob, path: string) {
  const res = await fetch('/api' + path, { method: 'PUT', body })
  if (!res.ok) throw new Error((await res.json()).error)
}
/** What the crop shows. */
export const fromCanvas = (canvas: HTMLCanvasElement) => new Promise<Blob>((done, fail) => canvas.toBlob(
  blob => blob ? done(blob) : fail(new Error('No se pudo procesar la imagen.')), 'image/webp', .85))

/** Changing your photo. `parts` goes anywhere in the page: the file field and the crop dialog. */
export function usePhoto(me: Member) {
  const picker = useRef<HTMLInputElement>(null)
  const { animation, setAnimation, photo, setPhoto, canvas, error, setError, reading, choose } = usePhotoCrop(`/api/avatars/${me.id}?v=${me.avatar}`, true)
  const parts = <>
    <input type="file" hidden ref={picker} accept="image/gif,image/png,image/jpeg,image/webp" aria-label="Foto de perfil"
      onChange={(e) => { const f = e.target.files?.[0]; if (f) choose(f); e.target.value = '' }} />
    {error && <p className="error" role="alert">{error}</p>}
    {animation && createPortal(
      <Dialog title="Foto de perfil animada" onClose={() => setAnimation(null)} onSave={() => sendImage(animation.file, '/me/avatar')}>
        <div className="animated-photo"><Moving src={animation.url} avatar /></div>
        <small>Se guardará el archivo completo. La foto se verá centrada, sin recorte manual ni zoom.</small>
      </Dialog>, document.body)}
    {photo && createPortal(
      <Dialog title="Ajustar foto de perfil" onClose={() => setPhoto(null)} onSave={async () => sendImage(await fromCanvas(canvas.current!), '/me/avatar')}>
        <CropPhoto image={photo} canvas={canvas} round />
      </Dialog>, document.body)}
  </>
  return { parts, reading, pick: () => picker.current!.click(), adjust: () => choose(),
    remove: () => api('/me/avatar', { method: 'DELETE' }).catch((e) => setError(messageOf(e))) }
}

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

function TwoStep({ on, google }: { on: boolean; google: boolean }) {
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null)
  const [confirmGoogle, setConfirmGoogle] = useState(false)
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
  if (google && !setup) {
    return <div className="codes" aria-label="Verificación en dos pasos">
      <h3>Verificación en dos pasos</h3>
      <p className="hint">{on ? 'Activada. Confirma tu cuenta de Google para desactivarla.' : 'Confirma tu cuenta de Google para configurarla.'}</p>
      {!confirmGoogle ? <button type="button" onClick={() => setConfirmGoogle(true)}>{on ? 'Desactivar dos pasos' : 'Configurar'}</button> :
      <GoogleButton required onCredential={async credential => {
        const options = { method: 'POST', body: { credential } }
        if (on) await api('/me/2fa/disable', options)
        else setSetup(await api('/me/2fa/setup', options))
        setConfirmGoogle(false)
      }} />}
    </div>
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

const PUSH_HELP = {
  blocked: 'Los avisos están bloqueados. Permítelos para esta página en los ajustes del navegador o del sistema, y recarga.',
  install: 'En iPhone y iPad, pulsa Compartir → «Añadir a pantalla de inicio», abre useCord desde ese icono y activa aquí los avisos.',
  unsupported: 'Este navegador no admite avisos.',
}

function Notices({ push }: { push: Push }) {
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const attempt = async (work: () => Promise<unknown>, done = '') => {
    setBusy(true); setMessage(null)
    try { await work(); if (done) setMessage({ text: done }) }
    catch (e) { setMessage({ text: messageOf(e), bad: true }) }
    setBusy(false)
  }
  const { state } = push
  return (
    <div className="sounds" role="group" aria-label="Avisos"><h3>Avisos</h3>
      {state !== 'on' && state !== 'off' ? <p className="hint">{PUSH_HELP[state]}</p> : <>
        <label className="check"><input type="checkbox" checked={state === 'on'} disabled={busy}
          onChange={() => attempt(state === 'on' ? push.disable : push.enable)} />Avisos en este dispositivo</label>
        {state === 'on' && <label className="check"><input type="checkbox" checked={push.preview} disabled={busy}
          onChange={(e) => attempt(() => push.setPreview(e.target.checked))} />Mostrar el texto del mensaje</label>}
        <p className="hint">Menciones, mensajes y llamadas privadas, también con useCord cerrado. El texto se ve en la pantalla bloqueada.</p>
        {state === 'on' && <button type="button" disabled={busy} onClick={() => attempt(() => api('/push/test', { method: 'POST' }), 'Aviso enviado.')}>Enviar aviso de prueba</button>}
      </>}
      {message && <p className={message.bad ? 'error' : 'ok'} role={message.bad ? 'alert' : 'status'}>{message.text}</p>}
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
