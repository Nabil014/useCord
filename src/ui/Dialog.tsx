import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { messageOf } from '../lib/api.ts'

export function Dialog({ title, saveLabel = 'Guardar', onClose, onSave, danger, children }: {
  saveLabel?: string; title: string; onClose: () => void; onSave?: ((data: FormData) => Promise<unknown>) | undefined
  danger?: { label: string; confirm: string; run: () => Promise<unknown> } | undefined; children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { ref.current!.showModal() }, [])
  const attempt = async (work: () => Promise<unknown>) => {
    setBusy(true); setError('')
    try { await work(); onClose() } catch (e) { setError(messageOf(e)); setBusy(false) }
  }
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title}>
      <form onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        if (onSave) attempt(() => onSave(data))
      }}>
        <h2>{title}</h2>
        {children}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          {danger && <button type="button" className="delete" disabled={busy} onClick={() => { if (confirm(danger.confirm)) attempt(danger.run) }}>{danger.label}</button>}
          <button type="button" onClick={onClose}>{onSave ? 'Cancelar' : 'Cerrar'}</button>
          {onSave && <button className="primary" disabled={busy}>{saveLabel}</button>}
        </div>
      </form>
    </dialog>
  )
}
