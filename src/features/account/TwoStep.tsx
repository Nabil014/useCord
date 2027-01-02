import { useState } from 'react'
import { api } from '../../lib/api.ts'
import { Password } from '../../ui/Password.tsx'
import { Section } from '../../ui/Section.tsx'
import { GoogleButton } from '../auth/index.ts'

export function TwoStep({ on, google }: { on: boolean; google: boolean }) {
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
