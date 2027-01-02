import { useState, type FormEvent } from 'react'
import { REQUEST_KINDS, turnOf, type HelpRequest, type RequestAction } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { ago } from '../../lib/dates.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { Button } from '../../ui/Button.tsx'
import { box } from '../../ui/Field.tsx'
import { cn } from '../../ui/cn.ts'
import { Icon } from '../../ui/Icon.tsx'
import { ErrorText } from '../../ui/Text.tsx'
import { KIND_ICONS } from './AskDialog.tsx'
import { linkName, stateOf } from './words.ts'

type Writing = { action: 'reply' | 'changes'; label: string; send: string }

/** Something asked of you, or by you, with what can be done about it now. `onTalk` is missing for who is already in a call with them. */
export function RequestCard({ request: r, me, now, onTalk }: { request: HelpRequest; me: string; now: number; onTalk?: (() => void) | undefined }) {
  const [writing, setWriting] = useState<Writing | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const mine = r.from === me, other = mine ? { id: r.to, name: r.toName } : { id: r.from, name: r.fromName }
  const state = stateOf(r, me), turn = turnOf(r) === me
  const act = async (body: RequestAction) => {
    setBusy(true); setError('')
    try { await api('/requests/' + r.id, { method: 'POST', body }); setWriting(null) } catch (e) { setError(messageOf(e)) }
    setBusy(false)
  }
  const send = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    act({ action: writing!.action, text: String(new FormData(e.currentTarget).get('text')) })
  }
  const button = (label: string, onClick: () => void, main = false) =>
    <Button size="sm" look={main ? 'primary' : 'soft'} disabled={busy} onClick={onClick}>{label}</Button>
  const reply = (label: string, main = false) => button(label, () => setWriting({ action: 'reply', label: `Respuesta para ${other.name}`, send: 'Enviar' }), main)
  return (
    <article aria-label={`${REQUEST_KINDS[r.kind]} ${mine ? 'para' : 'de'} ${other.name}`} className="flex gap-3 border-b border-line py-4 last:border-0">
      <Avatar id={other.id} name={other.name} className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <header className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <strong className="font-semibold wrap-anywhere">{mine ? `Para ${other.name}` : other.name}</strong>
          <span className={cn('inline-flex items-center gap-1 text-sm font-medium', r.kind === 'blocker' ? 'text-bad' : 'text-dim')}><Icon name={KIND_ICONS[r.kind]} size={14} />{REQUEST_KINDS[r.kind]}</span>
          <time className="text-sm text-dim" dateTime={new Date(r.created).toISOString()}>{ago(r.created, now)}</time>
          <span className={cn('ml-auto text-sm font-semibold max-sm:ml-0', state.good ? 'text-live' : 'text-dim')}>{state.text}</span>
        </header>
        <p className="mt-1 whitespace-pre-wrap wrap-anywhere">{r.text}</p>
        {r.link && <a href={r.link} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex min-h-6 items-center text-sm font-semibold text-link underline underline-offset-2">{linkName(r.link)}</a>}
        {!!r.replies.length && <ul className="mt-2 grid gap-1.5">{r.replies.map((x, i) => (
          <li key={i} className="rounded-md bg-raised px-3 py-2 whitespace-pre-wrap wrap-anywhere"><strong className="font-semibold">{x.userId === me ? 'Tú' : other.name}: </strong>{x.text}</li>
        ))}</ul>}
        {writing ? <form onSubmit={send} className="mt-3 grid gap-2">
          <textarea data-slot="input" name="text" aria-label={writing.label} required maxLength={1000} rows={3} autoFocus className={box + ' h-auto resize-y py-2.5'} />
          <div className="flex gap-2"><Button size="sm" look="primary" type="submit" disabled={busy}>{writing.send}</Button><Button size="sm" onClick={() => setWriting(null)}>Cancelar</Button></div>
        </form> : <div className="mt-3 flex flex-wrap gap-2 empty:hidden">
          {!mine && turn && <>
            {r.kind !== 'review' ? reply('Responder', true)
              : r.status === 'waiting' ? button('Empezar a revisar', () => act({ action: 'start' }), true)
                : <>{button('Aprobar', () => act({ action: 'approve' }), true)}{button('Pedir cambios', () => setWriting({ action: 'changes', label: 'Qué hay que cambiar', send: 'Pedir cambios' }))}</>}
            {r.kind === 'blocker' && button('Ya está resuelto', () => act({ action: 'resolve' }))}
          </>}
          {mine && turn && (r.status === 'changes' ? button('Ya lo corregí', () => act({ action: 'reply', text: 'Ya lo corregí.' }), true)
            : button('Quedó resuelto', () => act({ action: 'resolve' }), true))}
          {mine && turn && r.status === 'answered' && reply('Seguir preguntando')}
          {onTalk && button(mine ? `Hablar con ${other.name}` : 'Hablar ahora', onTalk)}
          {!mine && turn && !r.later && button('En 15 min', () => act({ action: 'later' }))}
          {mine && !turn && button('Ya no hace falta', () => act({ action: 'resolve' }))}
        </div>}
        <ErrorText className="mt-2">{error}</ErrorText>
      </div>
    </article>
  )
}
