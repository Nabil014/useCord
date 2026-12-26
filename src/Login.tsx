import { useState, type FormEvent } from 'react'
import { api, messageOf } from './api.ts'

export function Login({ onDone }: { onDone: () => void }) {
  const invited = new URLSearchParams(location.hash.slice(1)).get('invite') ?? ''
  const [join, setJoin] = useState(!!invited)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    setBusy(true)
    setError('')
    try {
      await api(join ? '/register' : '/login', { method: 'POST', body: Object.fromEntries(new FormData(form)) })
      history.replaceState(null, '', location.pathname)
      onDone()
    } catch (err) {
      setError(messageOf(err))
      setBusy(false)
    }
  }

  return (
    <main className="login">
      <form onSubmit={submit}>
        <h1>useCord</h1>
        <p>{join ? 'Crea tu cuenta con la invitación que te enviaron.' : 'Entra para hablar con tu grupo.'}</p>
        <label>Nombre<input name="name" autoComplete="username" required maxLength={32} autoFocus /></label>
        <label>Contraseña
          <input name="password" type="password" autoComplete={join ? 'new-password' : 'current-password'} required minLength={join ? 8 : 1} />
        </label>
        {join && <label>Invitación<input name="invite" defaultValue={invited} required autoComplete="off" /></label>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{join ? 'Crear cuenta' : 'Entrar'}</button>
        <button type="button" className="link" onClick={() => { setJoin(!join); setError('') }}>
          {join ? 'Ya tengo cuenta' : 'Tengo una invitación'}
        </button>
      </form>
    </main>
  )
}
