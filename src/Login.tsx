import { useEffect, useState, type FormEvent } from 'react'
import { api, ApiError, messageOf } from './api.ts'
import { Logo } from './Icon.tsx'

export function Login({ onDone }: { onDone: () => void }) {
  const invited = new URLSearchParams(location.hash.slice(1)).get('invite') ?? ''
  const [join, setJoin] = useState(!!invited)
  const [recovery, setRecovery] = useState(() => new URLSearchParams(location.hash.slice(1)).get('reset') ?? '')
  const [recovered, setRecovered] = useState('') // Name of the account whose password was just changed.
  const [needCode, setNeedCode] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const changed = () => setRecovery(new URLSearchParams(location.hash.slice(1)).get('reset') ?? '')
    addEventListener('hashchange', changed)
    return () => removeEventListener('hashchange', changed)
  }, [])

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
        setRecovered(name)
        return setBusy(false)
      }
      await api(join ? '/register' : '/login', { method: 'POST', body })
      history.replaceState(null, '', location.pathname)
      onDone()
    } catch (err) {
      if (err instanceof ApiError && err.needCode) setNeedCode(true)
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
            <label>Contraseña nueva<input name="password" type="password" autoComplete="new-password" required minLength={8} autoFocus /></label>
            {error && <p className="error" role="alert">{error}</p>}
            <button className="primary" disabled={busy}>Cambiar contraseña</button>
          </form>
        ) : (
          <form key="enter" onSubmit={submit}>
            <h1>{join ? 'Crea tu cuenta' : 'Hola de nuevo'}</h1>
            {recovered && <p className="ok" role="status">Contraseña cambiada. Ya puedes entrar.</p>}
            <label>Nombre<input name="name" defaultValue={recovered} autoComplete="username" required maxLength={32} autoFocus /></label>
            <label>Contraseña
              <input name="password" type="password" autoComplete={join ? 'new-password' : 'current-password'} required minLength={join ? 8 : 1}
                placeholder={join ? 'Mínimo 8 caracteres' : undefined} />
            </label>
            {join && <label>Invitación<input name="invite" defaultValue={invited} required autoComplete="off" /></label>}
            {needCode && !join && <label>Código de verificación<input name="code" autoComplete="one-time-code" required maxLength={32} autoFocus /></label>}
            {error && <p className="error" role="alert">{error}</p>}
            <button className="primary" disabled={busy}>{join ? 'Crear cuenta' : 'Entrar'}</button>
            <button type="button" className="link" onClick={() => { setJoin(!join); setError(''); setNeedCode(false) }}>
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
