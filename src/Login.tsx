import { useState, type FormEvent } from 'react'
import { api, messageOf } from './api.ts'
import joinArt from './assets/join.svg'
import loginArt from './assets/login.svg'
import { Icon, Logo } from './Icon.tsx'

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
    <main className={'login' + (join ? ' join' : '')}>
      <div className="login-side">
        <div className="brand"><Logo size={44} /><span>useCord</span></div>
        <form onSubmit={submit}>
          <h1>{join ? 'Te guardamos un sitio.' : 'Tu equipo, en la misma sala.'}</h1>
          <label>Nombre<input name="name" autoComplete="username" required maxLength={32} autoFocus /></label>
          <label>Contraseña
            <input name="password" type="password" autoComplete={join ? 'new-password' : 'current-password'} required minLength={join ? 8 : 1}
              placeholder={join ? 'Mínimo 8 caracteres' : undefined} />
          </label>
          {join && <label>Invitación<input name="invite" defaultValue={invited} required autoComplete="off" /></label>}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary" disabled={busy}>{join ? 'Crear cuenta' : 'Entrar'}<Icon name="right" /></button>
          <button type="button" className="link" onClick={() => { setJoin(!join); setError('') }}>
            {join ? 'Ya tengo cuenta' : 'Tengo una invitación'}
          </button>
        </form>
        <p className="hint">{join ? '¿Sin invitación? Pídela a un administrador.' : 'Privado: solo se entra con invitación.'}</p>
      </div>
      <div className="mosaic" aria-hidden="true">
        <img src={join ? joinArt : loginArt} alt="" />
        {join && <span>Tú</span>}
      </div>
    </main>
  )
}
