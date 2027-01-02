// What rings for you, one at a time: a private call, a call to everyone, an invitation or someone at the door.
import { useEffect, useState, type FormEvent } from 'react'
import type { HelpRequest, RequestAction } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import { play } from '../../lib/sounds.ts'
import { attempt, dropRing, open, startCall } from '../../store/actions.ts'
import { ringingOf, selfOf } from '../../store/selectors.ts'
import { set, useApp, type Ring } from '../../store/store.ts'
import { Button } from '../../ui/Button.tsx'
import { box } from '../../ui/Field.tsx'
import { Icon } from '../../ui/Icon.tsx'
import { Ringing } from '../call/index.ts'

const act = (r: HelpRequest, body: RequestAction) => attempt(() => api('/requests/' + r.id, { method: 'POST', body }))

/** In their private conversation, waiting for you. The reason is the last thing they tried to talk about. */
function PrivateCall() {
  const from = useApp(ringingOf)!
  const reason = useApp((s) => s.requests.filter((r) => r.called && r.status !== 'done' && (r.from === from.peer || r.to === from.peer)).sort((a, b) => b.called! - a.called!)[0])
  const me = useApp(selfOf), inCall = useApp((s) => !!s.callId)
  const [writing, setWriting] = useState(false)
  const ignore = () => set((s) => ({ ignored: [...s.ignored, from.id] }))
  const answer = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); act(reason!, { action: 'reply', text: String(new FormData(e.currentTarget).get('text')) }); ignore() }
  const quiet = me.availability === 'dnd' || !!me.focus, blocked = reason?.kind === 'blocker' && reason.to === me.id && me.availability !== 'dnd'
  return (
    <Ringing id={from.id} from={{ id: from.peer!, name: from.name }} label={`Llamada de ${from.name}`} title={<><strong className="font-semibold">{from.name}</strong> te está llamando</>} reason={reason?.text}
      sound={quiet ? blocked ? 'once' : 'none' : inCall ? 'discreet' : 'ring'}>
      {writing ? <form className="flex basis-full gap-2 max-sm:col-span-2" onSubmit={answer}>
        <input data-slot="input" name="text" required maxLength={1000} autoFocus aria-label={`Respuesta para ${from.name}`} className={box + ' min-w-0 flex-1'} /><Button size="sm" look="primary" type="submit">Enviar</Button>
      </form> : <>
        <Button size="sm" look="primary" onClick={() => startCall(from)}><Icon name="phone" size={16} className="max-sm:hidden" />Hablar ahora</Button>
        {reason && reason.to === me.id && <>
          <Button size="sm" onClick={() => { act(reason, { action: 'later' }); ignore() }}>En 15 min</Button>
          <Button size="sm" onClick={() => setWriting(true)}>Responder</Button>
        </>}
        <Button size="sm" onClick={ignore}>Ignorar</Button>
      </>}
    </Ringing>
  )
}

const LASTS = { all: 30_000, invite: 30_000, knock: 60_000 }

function OtherRing({ ring }: { ring: Ring }) {
  const room = useApp((s) => s.channels.find((c) => c.id === ring.room)), inCall = useApp((s) => !!s.callId)
  const { from, kind, reason, place } = ring
  useEffect(() => { const timer = setTimeout(() => dropRing(ring.id), LASTS[kind]); return () => clearTimeout(timer) }, [ring.id])
  const enter = (muted: boolean) => { dropRing(ring.id); if (room) open(room, muted) }
  const door = (isOpen: boolean) => { dropRing(ring.id); attempt(() => api(`/voice/${ring.room}/door`, { method: 'POST', body: { user: from.id, open: isOpen } })) }
  const text = { all: `llama a todos en ${place}`, invite: `te invita a ${place}`, knock: 'toca la puerta' }[kind]
  return (
    <Ringing id={ring.id} from={from} label={`${from.name} ${kind === 'all' ? 'llama a todos' : text}`} reason={reason} sound={inCall ? 'discreet' : 'ring'}
      title={<><strong className="font-semibold">{from.name}</strong> {text}{ring.urgent && <strong className="font-semibold text-bad"> · Urgente</strong>}</>}>
      {kind === 'knock' ? <Button size="sm" look="primary" onClick={() => door(true)}>Abrir</Button>
        : <Button size="sm" look="primary" onClick={() => enter(kind === 'all')}><Icon name="phone" size={16} />Unirme</Button>}
      {kind === 'invite' && ring.request && <Button size="sm" onClick={() => { dropRing(ring.id); attempt(() => api('/requests/' + ring.request, { method: 'POST', body: { action: 'later' } })) }}>En 15 min</Button>}
      <Button size="sm" onClick={() => (kind === 'knock' ? door(false) : dropRing(ring.id))}>Ahora no</Button>
    </Ringing>
  )
}

export function Rings() {
  const calling = useApp(ringingOf), first = useApp((s) => s.rings[0]), others = useApp((s) => s.rings.length)
  // What waits behind is told too, without covering what is on screen.
  useEffect(() => { if (others > 1 || (others && calling)) play('message') }, [others])
  return calling ? <PrivateCall key={calling.id} /> : first ? <OtherRing key={first.id} ring={first} /> : null
}
