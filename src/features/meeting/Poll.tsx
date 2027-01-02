import { useState, type FormEvent } from 'react'
import type { Poll as Asked } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { Icon } from '../../ui/Icon.tsx'
import { ErrorText, Hint } from '../../ui/Text.tsx'

/** `manage`: you run the room, so you can end someone else's. */
export function Poll({ channelId, poll, me, manage, nameOf }: { channelId: string; poll: Asked | null; me: string; manage: boolean; nameOf: (id: string) => string }) {
  const [error, setError] = useState('')
  const [asking, setAsking] = useState(false)
  const act = (work: Promise<unknown>) => work.then(() => setError(''), (e) => setError(messageOf(e)))
  const path = `/voice/${channelId}/poll`
  const ask = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    act(api(path, { method: 'POST', body: { question: data.get('question'), options: data.getAll('option').filter((o) => String(o).trim()) } }).then(() => setAsking(false)))
  }
  if (!poll || (poll.closed && asking)) return (
    <form onSubmit={ask} className="grid content-start gap-4">
      <Field label="Pregunta" name="question" required maxLength={200} placeholder="¿Cuándo salimos?" autoComplete="off" />
      {[1, 2, 3].map((n) => <Field key={n} label={n === 3 ? 'Opción 3 (opcional)' : `Opción ${n}`} name="option" required={n < 3} maxLength={80} autoComplete="off" />)}
      <ErrorText>{error}</ErrorText>
      <Button type="submit" look="primary" className="justify-self-start">Abrir votación</Button>
      <Hint>La opción ganadora se guarda como decisión.</Hint>
    </form>
  )
  const votes = Object.entries(poll.votes), most = Math.max(...poll.options.map((_, i) => votes.filter(([, v]) => v === i).length))
  const winners = most ? poll.options.filter((_, i) => votes.filter(([, v]) => v === i).length === most) : []
  return (
    <div className="grid content-start gap-3">
      <h4 className="text-base font-bold text-balance wrap-anywhere">{poll.question}</h4>
      {poll.options.map((option, i) => {
        const who = votes.filter(([, v]) => v === i).map(([id]) => nameOf(id)).sort((a, b) => a.localeCompare(b)), mine = poll.votes[me] === i
        return (
          <button key={i} data-slot="button" type="button" aria-disabled={poll.closed} aria-pressed={mine} onClick={() => poll.closed || act(api(path + '/vote', { method: 'PUT', body: { option: i } }))}
            className="relative grid min-h-12 gap-0.5 overflow-hidden rounded-lg border border-line bg-rail px-3 py-2 text-left not-aria-disabled:hover:bg-raised aria-disabled:cursor-default aria-pressed:border-link">
            <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-mention transition-[width]" style={{ width: `${votes.length ? who.length / votes.length * 100 : 0}%` }} />
            <span className="relative flex items-center gap-2 font-semibold"><span className="min-w-0 flex-1 wrap-anywhere">{option}</span>{mine && <Icon name="check" size={16} className="shrink-0 text-link" />}<span className="tabular-nums" aria-label={`${who.length} ${who.length === 1 ? 'voto' : 'votos'}`}>{who.length}</span></span>
            {!!who.length && <span className="relative text-sm text-dim wrap-anywhere">{who.join(', ')}</span>}
          </button>
        )
      })}
      <ErrorText>{error}</ErrorText>
      {poll.closed ? <>
        <p role="status">{winners.length === 1 ? <>Se decidió: <strong className="font-semibold">{winners[0]}</strong>. Queda en la ficha de la reunión.</> : winners.length ? 'Hubo empate: no se guardó ninguna decisión.' : 'Nadie votó.'}</p>
        <Button className="justify-self-start" onClick={() => setAsking(true)}>Nueva votación</Button>
      </> : poll.userId === me || manage ? <Button className="justify-self-start" onClick={() => act(api(path, { method: 'DELETE' }))}>Terminar votación</Button>
        : <Hint>La termina {nameOf(poll.userId)}. Puedes cambiar tu voto hasta entonces.</Hint>}
    </div>
  )
}
