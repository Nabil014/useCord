import { useState } from 'react'
import { api } from '../../lib/api.ts'
import { Button } from '../../ui/Button.tsx'
import { Field, Password } from '../../ui/Field.tsx'
import { part, Section } from '../../ui/Section.tsx'
import { Hint } from '../../ui/Text.tsx'
import { GoogleButton } from '../auth/index.ts'

export function TwoStep({ on, google }: { on: boolean; google: boolean }) {
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null)
  const [confirmGoogle, setConfirmGoogle] = useState(false)
  const [codes, setCodes] = useState<string[] | null>(null)
  if (codes) {
    return (
      <div className={part}>
        <h3 className="text-lg font-bold">Guarda estos códigos</h3>
        <Hint>Cada uno sirve una vez, si pierdes el teléfono. No se vuelven a mostrar.</Hint>
        <ul aria-label="Códigos de respaldo" className="grid grid-cols-2 gap-1.5 rounded-lg bg-side p-3.5">{codes.map((c) => <li key={c}><code>{c}</code></li>)}</ul>
        <Button className="justify-self-start" onClick={() => setCodes(null)}>Ya los guardé</Button>
      </div>
    )
  }
  if (google && !setup) {
    return <div className={part} aria-label="Verificación en dos pasos">
      <h3 className="text-lg font-bold">Verificación en dos pasos</h3>
      <Hint>{on ? 'Activada. Confirma tu cuenta de Google para desactivarla.' : 'Confirma tu cuenta de Google para configurarla.'}</Hint>
      {!confirmGoogle ? <Button className="justify-self-start" onClick={() => setConfirmGoogle(true)}>{on ? 'Desactivar dos pasos' : 'Configurar'}</Button> :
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
        <p className="text-sm font-medium text-live">Activada.</p>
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
      <Hint>En tu aplicación de autenticación, añade una cuenta con esta clave. <a href={setup.uri}>Abrir en la aplicación</a></Hint>
      <code className="secret block rounded-lg bg-side p-3.5 text-[16px] wrap-anywhere select-all">{setup.secret.match(/.{4}/g)!.join(' ')}</code>
      <Field label="Código de 6 cifras" name="code" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} />
    </Section>
  ) : (
    <Section key="start" title="Verificación en dos pasos" submit="Configurar" done="" onSubmit={async (data) =>
      setSetup(await api('/me/2fa/setup', { method: 'POST', body: { password: data.get('password') } }))}>
      <Password label="Contraseña actual" name="password" autoComplete="current-password" required />
    </Section>
  )
}
