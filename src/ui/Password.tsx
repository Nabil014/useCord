import { useState, type InputHTMLAttributes } from 'react'
import { Icon } from './Icon.tsx'

/** A password field with an eye to check what was typed. The button stays outside the label, so it isn't part of the field's name. */
export function Password({ label, ...input }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false)
  return (
    <div className="password">
      <label>{label}<input {...input} type={shown ? 'text' : 'password'} autoCapitalize="none" spellCheck={false} /></label>
      <button type="button" aria-label={`Mostrar ${label.toLowerCase()}`} aria-pressed={shown}
        title={shown ? 'Ocultar' : 'Mostrar'} onClick={() => setShown(!shown)}>
        <Icon name={shown ? 'eyeOff' : 'eye'} />
      </button>
    </div>
  )
}
