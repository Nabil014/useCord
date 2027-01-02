import { useState } from 'react'
import type { HelpRequest, Member, TalkHow } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import { stateText } from '../../lib/people.ts'
import { putRequest } from '../../store/actions.ts'
import { callOf } from '../../store/selectors.ts'
import { useApp } from '../../store/store.ts'
import { startTalk, whereOf } from '../../store/talk.ts'
import type { Where } from '../../store/where.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { box, Check, Fieldset } from '../../ui/Field.tsx'
import { Option } from '../../ui/Option.tsx'
import { Hint } from '../../ui/Text.tsx'

type Way = TalkHow | 'later' | 'note'
const WAYS: Record<Way, { label: string; send: string; hint: string }> = {
  call: { label: 'Llamar', send: 'Llamar', hint: 'Le suena 30 segundos. Si no contesta, queda en su Mi día.' },
  invite: { label: 'Traer a mi sala', send: 'Invitar', hint: 'Le llega una invitación para entrar donde estás.' },
  join: { label: 'Entrar a su sala', send: 'Entrar', hint: 'Entras con el micrófono apagado y le avisamos de que vas.' },
  knock: { label: 'Tocar la puerta', send: 'Tocar', hint: 'Todos en esa sala ven quién eres y el motivo. Entras si alguien abre.' },
  later: { label: 'En 15 min', send: 'Proponer', hint: 'Les avisamos a los dos dentro de 15 minutos.' },
  note: { label: 'Dejar aviso', send: 'Dejar aviso', hint: 'Queda en su Mi día hasta que lo atienda.' },
}

/** What can be done, the best first. */
function waysFor(where: Where, { inRoom, inCall, blocker, known }: { inRoom: boolean; inCall: boolean; blocker: boolean; known: boolean }): Way[] {
  // What is already asked is already in their day.
  const wait: Way[] = known ? [] : ['later', 'note']
  switch (where) {
    case 'here': case 'free': return inRoom ? ['invite', 'call', ...wait.slice(1)] : inCall ? ['call', ...wait.slice(1)] : ['call', ...wait]
    case 'room': return ['join', ...wait]
    case 'door': return ['knock', ...wait]
    case 'talking': return wait
    case 'quiet': return blocker ? ['call', ...wait.slice(1)] : wait.slice(1)
    case 'away': return wait.slice(1)
  }
}

export function TalkDialog({ person, request, onClose }: { person: Member; request: HelpRequest | undefined; onClose: () => void }) {
  const where = useApp((s) => whereOf(s, person.id)), mine = useApp(callOf), theirs = useApp((s) => s.channels.find((c) => c.id === s.presence.voice[person.id]))
  const [blocker, setBlocker] = useState(false)
  const [picked, setPicked] = useState<Way | null>(null)
  const urgent = request ? request.kind === 'blocker' && request.to === person.id : blocker
  const ways = waysFor(where, { inRoom: !!mine && !mine.direct && !mine.guest, inCall: !!mine, blocker: urgent && person.availability !== 'dnd', known: !!request })
  const way = picked && ways.includes(picked) ? picked : ways[0]
  const state = { here: 'Está en tu sala.', free: `${person.name} puede hablar ahora.`, room: `Está en ${theirs?.name ?? 'una sala'}.`, door: 'Está en una sala privada.', talking: 'Está en otra llamada.',
    quiet: `${stateText(person)}: no le interrumpas ahora.${urgent && person.availability !== 'dnd' ? ' Por ser un bloqueo, puede sonar una vez.' : ''}`, away: 'No está ahora.' }[where]
  return (
    <Dialog title={`Hablar con ${person.name}`} saveLabel={way ? WAYS[way].send : 'Hablar'} onClose={onClose} onSave={way && (async (data) => {
      const text = String(data.get('text') ?? '').trim(), kind = blocker ? 'blocker' : 'question'
      if (way === 'later' || way === 'note') putRequest(await api<HelpRequest>('/requests', { method: 'POST', body: { to: person.id, text, kind, later: way === 'later' } }))
      else await startTalk(way, person.id, request ? { request: request.id } : { text, kind })
    })}>
      <p role="status" className="text-dim">{state}</p>
      {request ? <p className="rounded-md bg-raised px-3 py-2 whitespace-pre-wrap wrap-anywhere">{request.text}</p> : <>
        <label className="grid gap-1.5 text-sm font-semibold text-ink">¿Para qué?
          <textarea data-slot="input" name="text" required maxLength={1000} rows={2} autoFocus placeholder="Una duda con la entrega" className={box + ' h-auto resize-y py-2.5'} /></label>
        <Check checked={blocker} onChange={(e) => setBlocker(e.target.checked)}>Me tiene bloqueado: no puedo seguir sin esto</Check>
      </>}
      {ways.length > 1 && <Fieldset legend="¿Cómo?"><div className="grid grid-cols-[repeat(auto-fit,minmax(112px,1fr))] gap-2">{ways.map((w) =>
        <Option key={w} aria-pressed={way === w} onClick={() => setPicked(w)} className="min-h-11">{w === 'call' && mine ? 'Hablar aparte' : WAYS[w].label}</Option>)}</div></Fieldset>}
      <Hint>{way ? WAYS[way].hint : 'Ya está en su Mi día. Prueba cuando termine.'}</Hint>
    </Dialog>
  )
}
