import { useEffect, useRef, useState } from 'react'
import { api, messageOf } from '../../lib/api.ts'

interface GoogleId {
  initialize(options: { client_id: string; nonce: string; callback: (data: { credential: string }) => void }): void
  renderButton(element: HTMLElement, options: Record<string, string>): void
}

let script: Promise<GoogleId> | undefined
function loadGoogle() {
  return script ??= new Promise<GoogleId>((resolve, reject) => {
    const tag = document.createElement('script')
    tag.referrerPolicy = location.protocol === 'https:' ? 'strict-origin-when-cross-origin' : 'no-referrer-when-downgrade'
    tag.src = 'https://accounts.google.com/gsi/client'
    tag.onload = () => resolve((window as unknown as { google: { accounts: { id: GoogleId } } }).google.accounts.id)
    tag.onerror = () => {
      script = undefined
      reject(new Error('No se pudo cargar Google.'))
    }
    document.head.append(tag)
  })
}

export function GoogleButton({ onCredential, required = false }: {
  onCredential: (credential: string) => Promise<void>; required?: boolean
}) {
  const host = useRef<HTMLDivElement>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const callback = useRef(onCredential)
  useEffect(() => { callback.current = onCredential })
  useEffect(() => {
    let active = true
    async function render() {
      const config = await api<{ clientId: string | null; nonce: string }>('/google')
      if (!config.clientId) {
        if (required) throw new Error('El acceso con Google no está configurado.')
        return
      }
      const google = await loadGoogle()
      if (!active) return
      google.initialize({
        client_id: config.clientId, nonce: config.nonce,
        callback: async ({ credential }) => {
          if (!active) return
          try { await callback.current(credential) }
          catch (err) {
            if (active) {
              setError(messageOf(err))
              setRetry(n => n + 1)
            }
          }
        },
      })
      host.current!.replaceChildren()
      google.renderButton(host.current!, { theme: 'outline', size: 'large', text: 'continue_with', locale: 'es' })
    }
    render().catch(err => { if (active) setError(messageOf(err)) })
    return () => { active = false }
  }, [retry, required])
  return <>
    <div ref={host} className="google-button min-w-0 scheme-light empty:hidden" />
    {error && <p className="text-sm font-medium text-bad" role="alert">{error}</p>}
  </>
}
