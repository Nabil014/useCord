import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { messageOf } from '../lib/api.ts'
import { Button } from './Button.tsx'
import { frame } from './Modal.tsx'
import { ErrorText } from './Text.tsx'

/** A window with something to fill in, or only to read. Its buttons stay in sight while the rest scrolls. */
export function Dialog({ title, saveLabel = 'Guardar', saveDisabled, size, onClose, onSave, danger, children }: {
  saveLabel?: string; saveDisabled?: boolean; size?: 'md' | 'lg' | 'xl'; title: string; onClose: () => void; onSave?: ((data: FormData) => Promise<unknown>) | undefined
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
    <dialog ref={ref} data-slot="modal" onClose={onClose} aria-label={title} className={frame(size)}>
      <form className="flex min-h-0 flex-col" onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        if (onSave) attempt(() => onSave(data))
      }}>
        <h2 className="shrink-0 px-5 pt-5 pb-1 text-lg font-bold wrap-anywhere">{title}</h2>
        <div className="grid min-h-0 content-start gap-4 overflow-y-auto px-5 py-3 *:min-w-0">{children}</div>
        <ErrorText className="shrink-0 px-5 pt-2">{error}</ErrorText>
        <footer className="flex shrink-0 flex-wrap justify-end gap-2 px-5 pt-3 pb-5">
          {danger && <Button size="sm" className="mr-auto bg-red/12 text-bad hover:bg-red/20" disabled={busy} onClick={() => { if (confirm(danger.confirm)) attempt(danger.run) }}>{danger.label}</Button>}
          <Button size="sm" onClick={onClose}>{onSave ? 'Cancelar' : 'Cerrar'}</Button>
          {onSave && <Button size="sm" type="submit" look="primary" disabled={busy || saveDisabled}>{saveLabel}</Button>}
        </footer>
      </form>
    </dialog>
  )
}
