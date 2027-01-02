import { useEffect, useState, type FormEvent } from 'react'
import { api, ApiError, messageOf } from '../../lib/api.ts'
import { Button } from '../../ui/Button.tsx'
import { Field, Password } from '../../ui/Field.tsx'
import { AuthPage } from './AuthPage.tsx'
import { GoogleButton } from './GoogleButton.tsx'

const title = 'text-2xl font-bold tracking-tight'

export function Login({ onDone }: { onDone: () => void }) {
  const invited = new URLSearchParams(location.hash.slice(1)).get('invite') ?? ''
  const [join, setJoin] = useState(!!invited)
  const [recovery, setRecovery] = useState(() => new URLSearchParams(location.hash.slice(1)).get('reset') ?? '')
  const [recovered, setRecovered] = useState('') // Name of the account whose password was just changed.
  const [google, setGoogle] = useState('')
  const [needCode, setNeedCode] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const changed = () => setRecovery(new URLSearchParams(location.hash.slice(1)).get('reset') ?? '')
    addEventListener('hashchange', changed)
    return () => removeEventListener('hashchange', changed)
  }, [])

  async function googleLogin(credential: string) {
    setError('')
    if (join) return setGoogle(credential)
    try {
      await api('/google', { method: 'POST', body: { credential } })
      history.replaceState(null, '', location.pathname)
      onDone()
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
    try {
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
        await api('/google', { method: 'POST', body: { credential: google, code: body.code,
          registration: join && !needCode ? { name: body.name, invite: body.invite } : undefined } })
      } else await api(join ? '/register' : '/login', { method: 'POST', body })
      history.replaceState(null, '', location.pathname)
      onDone()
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
      <AuthPage>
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
    <AuthPage>
      <form key="enter" onSubmit={submit} className="grid gap-4">
        <div className="mb-1 grid gap-2">
          <h1 className={title}>{google && needCode ? 'Verificación en dos pasos' : join ? 'Crea tu cuenta' : 'Hola de nuevo'}</h1>
          <p className="text-dim">{join ? '¿Sin invitación? Pídela a un administrador.' : 'Privado: solo se entra con invitación.'}</p>
        </div>
        {recovered && <p className="font-medium text-live" role="status">Contraseña cambiada. Ya puedes entrar.</p>}
        {!google && !needCode && <GoogleButton onCredential={googleLogin} />}
        {google && !needCode && <p className="text-dim">Usaremos el correo de Google. Elige tu nombre en el servidor.</p>}
        {(!google || !needCode) && <>
          <Field label={join ? 'Nombre' : 'Nombre o correo electrónico'} name="name" defaultValue={recovered} autoComplete="username" required maxLength={join ? 32 : 254} autoFocus />
          {join && !google && <Field label="Correo electrónico" name="email" type="email" autoComplete="email" required maxLength={254} />}
          {!google && <Password label="Contraseña" name="password" autoComplete={join ? 'new-password' : 'current-password'} required minLength={join ? 8 : 1}
            placeholder={join ? 'Mínimo 8 caracteres' : undefined} />}
          {join && <Field label="Invitación" name="invite" defaultValue={invited} required autoComplete="off" />}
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
