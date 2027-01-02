import { useState, type FormEvent, type ReactNode } from 'react'
import { messageOf } from '../lib/api.ts'

/** A form of its own inside the dialog, with its own result message. */
export function Section({ title, submit, done, onSubmit, children }: {
  title: string; submit: string; done: string; onSubmit: (data: FormData, form: HTMLFormElement) => Promise<unknown>; children: ReactNode
}) {
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    setBusy(true); setMessage(null)
    try {
      await onSubmit(new FormData(form), form)
      if (done) setMessage({ text: done })
    } catch (err) { setMessage({ text: messageOf(err), bad: true }) }
    setBusy(false)
  }
  return (
    <form onSubmit={send} aria-label={title}>
      <h3>{title}</h3>
      {children}
      {message && <p className={message.bad ? 'error' : 'ok'} role={message.bad ? 'alert' : 'status'}>{message.text}</p>}
      <button className="primary" disabled={busy}>{submit}</button>
    </form>
  )
}
