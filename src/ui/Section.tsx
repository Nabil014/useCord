import { useState, type FormEvent, type ReactNode } from 'react'
import { messageOf } from '../lib/api.ts'
import { Button } from './Button.tsx'
import { Result, type Message } from './Text.tsx'

/** A part of a page of settings. */
export const part = 'mt-7 grid gap-4 border-t border-line pt-6'

/** A form of its own inside the dialog, with its own result message. */
export function Section({ title, submit, done, onSubmit, children }: {
  title: string; submit: string; done: string; onSubmit: (data: FormData, form: HTMLFormElement) => Promise<unknown>; children: ReactNode
}) {
  const [message, setMessage] = useState<Message | null>(null)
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
    <form onSubmit={send} aria-label={title} className={part}>
      <h3 className="text-lg font-bold">{title}</h3>
      {children}
      <Result message={message} />
      <Button type="submit" look="primary" className="justify-self-start" disabled={busy}>{submit}</Button>
    </form>
  )
}
