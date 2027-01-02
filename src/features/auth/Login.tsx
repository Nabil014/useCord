import { useEffect, useState, type FormEvent } from 'react'
import { api, ApiError, messageOf } from '../../lib/api.ts'
import { Logo } from '../../ui/Icon.tsx'
import { Password } from '../../ui/Password.tsx'
import { GoogleButton } from './GoogleButton.tsx'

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

  return (
    <main className="login">
      <div className="login-card">
        {recovery ? (
          <form key="reset" onSubmit={submit}>
            <h1>Elige otra contraseña</h1>
            <Password label="Contraseña nueva" name="password" autoComplete="new-password" required minLength={8} autoFocus />
            {error && <p className="error" role="alert">{error}</p>}
            <button className="primary" disabled={busy}>Cambiar contraseña</button>
          </form>
        ) : (
          <form key="enter" onSubmit={submit}>
            <h1>{google && needCode ? 'Verificación en dos pasos' : join ? 'Crea tu cuenta' : 'Hola de nuevo'}</h1>
            {recovered && <p className="ok" role="status">Contraseña cambiada. Ya puedes entrar.</p>}
            {!google && !needCode && <GoogleButton onCredential={googleLogin} />}
            {google && !needCode && <p className="hint">Usaremos el correo de Google. Elige tu nombre en el servidor.</p>}
            {(!google || !needCode) && <>
              <label>{join ? 'Nombre' : 'Nombre o correo electrónico'}<input name="name" defaultValue={recovered} autoComplete="username" required maxLength={join ? 32 : 254} autoFocus /></label>
              {join && !google && <label>Correo electrónico<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>}
              {!google && <Password label="Contraseña" name="password" autoComplete={join ? 'new-password' : 'current-password'} required minLength={join ? 8 : 1}
                placeholder={join ? 'Mínimo 8 caracteres' : undefined} />}
              {join && <label>Invitación<input name="invite" defaultValue={invited} required autoComplete="off" /></label>}
            </>}
            {needCode && <label>Código de verificación<input name="code" autoComplete="one-time-code" required maxLength={32} autoFocus /></label>}
            {error && <p className="error" role="alert">{error}</p>}
            <button className="primary" disabled={busy}>{join && !needCode ? 'Crear cuenta' : 'Entrar'}</button>
            {google && <button type="button" className="link" onClick={() => { setGoogle(''); setNeedCode(false); setError('') }}>Cancelar acceso con Google</button>}
            <button type="button" className="link" onClick={() => { setGoogle(''); setJoin(!join); setError(''); setNeedCode(false) }}>
              {join ? 'Ya tengo cuenta' : 'Tengo una invitación'}
            </button>
          </form>
        )}
        <div className="login-brand"><Logo size={84} /><strong>useCord</strong>
          <p className="hint">{join ? '¿Sin invitación? Pídela a un administrador.' : 'Privado: solo se entra con invitación.'}</p></div>
      </div>
    </main>
  )
}
