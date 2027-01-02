import { useEffect, useState, type FormEvent } from 'react'
import type { Invitation } from '../../../shared/schema.ts'
import { api, ApiError, messageOf } from '../../lib/api.ts'
import { Button } from '../../ui/Button.tsx'
import { Field, Password } from '../../ui/Field.tsx'
import { AuthPage } from './AuthPage.tsx'
import { GoogleButton } from './GoogleButton.tsx'

const title = 'text-2xl font-bold tracking-tight'

const inviteIn = (hash: string) => new URLSearchParams(hash.replace(/^#/, '')).get('invite') ?? ''

export function Login({ joining = false, onHome, onDone }: { joining?: boolean; onHome: () => void; onDone: (first: boolean) => void }) {
  const [invited, setInvited] = useState(() => inviteIn(location.hash))
  const [invitation, setInvitation] = useState<Invitation | null>() // undefined: not known yet, null: no longer valid
  const [join, setJoin] = useState(joining || !!invited)
  const [recovery, setRecovery] = useState(() => new URLSearchParams(location.hash.slice(1)).get('reset') ?? '')
  const [recovered, setRecovered] = useState('') // Name of the account whose password was just changed.
  const [google, setGoogle] = useState('')
  const [needCode, setNeedCode] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const changed = () => {
      setRecovery(new URLSearchParams(location.hash.slice(1)).get('reset') ?? '')
      const code = inviteIn(location.hash)
      if (code) { setInvited(code); setJoin(true) }
    }
    addEventListener('hashchange', changed)
    return () => removeEventListener('hashchange', changed)
  }, [])

  useEffect(() => {
    setInvitation(undefined)
    if (!invited) return
    let gone = false
    api<Invitation>('/invites/' + encodeURIComponent(invited)).then((i) => { if (!gone) setInvitation(i) },
      (e) => { if (!gone && e instanceof ApiError && e.status === 404) setInvitation(null) }) // Otherwise signing up will say what is wrong.
    return () => { gone = true }
  }, [invited])
  /** Nothing to write: it came in the link. */
  const known = !!invited && invitation !== null

  async function googleLogin(credential: string) {
    setError('')
    if (join) return setGoogle(credential)
    try {
      await api('/google', { method: 'POST', body: { credential } })
      history.replaceState(null, '', location.pathname)
      onDone(false)
    } catch (err) {
      if (!(err instanceof ApiError && err.needCode)) throw err
      setGoogle(credential)
      setNeedCode(true)
      setError(messageOf(err))
    }
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    setBusy(true)
    setError('')
    const body = Object.fromEntries(new FormData(form))
    if (typeof body.invite === 'string') body.invite = body.invite.split('invite=').at(-1)!.trim() // The whole link works too.
    try {
      let first = false
      if (recovery) {
        const { name } = await api<{ name: string }>('/reset', { method: 'POST', body: { ...body, code: recovery } })
        history.replaceState(null, '', location.pathname)
        setRecovery('')
        setJoin(false)
        setGoogle('')
        setNeedCode(false)
        setRecovered(name)
        return setBusy(false)
      }
      if (google) {
        first = !!(await api<{ first?: boolean }>('/google', { method: 'POST', body: { credential: google, code: body.code,
          registration: join && !needCode ? { name: body.name, invite: body.invite } : undefined } })).first
      } else first = !!(await api<{ first?: boolean }>(join ? '/register' : '/login', { method: 'POST', body })).first
      history.replaceState(null, '', location.pathname)
      onDone(first)
    } catch (err) {
      if (err instanceof ApiError && err.needCode) setNeedCode(true)
      else if (google && err instanceof ApiError && err.status === 401) {
        setGoogle('')
        setNeedCode(false)
      }
      setError(messageOf(err))
      setBusy(false)
    }
  }

  const fail = error && <p className="text-sm font-medium text-bad" role="alert">{error}</p>
  const other = 'justify-self-center px-2 text-sm font-semibold text-link hover:underline min-h-11'
  if (recovery) {
    return (
      <AuthPage onHome={onHome}>
        <form key="reset" onSubmit={submit} className="grid gap-4">
          <h1 className={title}>Elige otra contraseña</h1>
          <Password label="Contraseña nueva" name="password" autoComplete="new-password" required minLength={8} autoFocus />
          {fail}
          <Button type="submit" look="primary" disabled={busy}>Cambiar contraseña</Button>
        </form>
      </AuthPage>
    )
  }
  return (
    <AuthPage onHome={onHome}>
      <form key="enter" onSubmit={submit} className="grid gap-4">
        <div className="mb-1 grid gap-2">
          <h1 className={title}>{google && needCode ? 'Verificación en dos pasos' : !join ? 'Hola de nuevo' : invitation === null ? 'Esta invitación ya no sirve' : invitation?.first ? 'Abre tu oficina' : invitation ? `Únete a ${invitation.server}` : 'Crea tu cuenta'}</h1>
          <p className="text-dim">{!join ? 'Privado: solo se entra con invitación.' : invitation === null ? 'Caducó o ya se usó. Pide otra a quien te la envió.' : invitation?.first ? 'Crea tu cuenta: será la que administre la oficina.' : invitation ? `${invitation.by ? invitation.by + ' te invita. ' : ''}Crea tu cuenta para entrar.` : '¿Sin invitación? Pídela a quien administra la oficina.'}</p>
        </div>
        {recovered && <p className="font-medium text-live" role="status">Contraseña cambiada. Ya puedes entrar.</p>}
        {!google && !needCode && <GoogleButton onCredential={googleLogin} />}
        {google && !needCode && <p className="text-dim">Usaremos el correo de Google. Elige tu nombre en el servidor.</p>}
        {(!google || !needCode) && <>
          <Field label={join ? 'Nombre' : 'Nombre o correo electrónico'} name="name" defaultValue={recovered} autoComplete="username" required maxLength={join ? 32 : 254} autoFocus />
          {join && !google && <Field label="Correo electrónico" name="email" type="email" autoComplete="email" required maxLength={254} />}
          {!google && <Password label="Contraseña" name="password" autoComplete={join ? 'new-password' : 'current-password'} required minLength={join ? 8 : 1}
            placeholder={join ? 'Mínimo 8 caracteres' : undefined} />}
          {join && (known ? <input type="hidden" name="invite" value={invited} /> : <Field key={invited} label="Enlace o código de invitación" name="invite" required autoComplete="off" />)}
        </>}
        {needCode && <Field label="Código de verificación" name="code" autoComplete="one-time-code" required maxLength={32} autoFocus />}
        {fail}
        <Button type="submit" look="primary" disabled={busy}>{join && !needCode ? 'Crear cuenta' : 'Entrar'}</Button>
        {google && <button data-slot="button" type="button" className={other} onClick={() => { setGoogle(''); setNeedCode(false); setError('') }}>Cancelar acceso con Google</button>}
        <button data-slot="button" type="button" className={other} onClick={() => { setGoogle(''); setJoin(!join); setError(''); setNeedCode(false) }}>
          {join ? 'Ya tengo cuenta' : 'Tengo una invitación'}
        </button>
      </form>
    </AuthPage>
  )
}
