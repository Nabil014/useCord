// The list of people with their volume and what a moderator can do.
import type { Participant, RemoteParticipant } from 'livekit-client'
import { useState } from 'react'
import type { Channel } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { Button } from '../../ui/Button.tsx'
import { Dialog } from '../../ui/Dialog.tsx'
import { box } from '../../ui/Field.tsx'
import { ErrorText } from '../../ui/Text.tsx'
import { applyVolume, setOff, volumeOf } from './volumes.ts'

function Person({ p, local, channelId, moderate, rooms, onError }: {
  p: Participant; local: boolean; channelId: string; moderate: boolean; rooms: Channel[]; onError: (message: string) => void
}) {
  const [volume, setVolume] = useState(() => volumeOf(p.identity))
  const name = p.name || p.identity
  const act = (path: string, method: string, body?: unknown) =>
    api(`/voice/${channelId}/participants/${p.identity}${path}`, { method, body }).then(() => onError(''), (e) => onError(messageOf(e)))
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
      <Avatar id={p.identity} name={name} />
      <strong className="min-w-0 flex-1 font-semibold wrap-anywhere">{name}{local && ' (tú)'}</strong>
      {!local && <label className="flex items-center gap-2">
        <input data-slot="input" className="h-9 w-32 accent-link pointer-coarse:h-11" type="range" min={0} max={100} step={5} value={volume} aria-label={`Volumen de ${name}`} onChange={(e) => {
          const next = Number(e.target.value)
          setVolume(next)
          localStorage['volume:' + p.identity] = next
          setOff('silenced', p.identity, false) // Moving the volume means you want to hear them.
          applyVolume(p as RemoteParticipant)
        }} />
        <small className="w-10 text-right tabular-nums">{volume}%</small>
      </label>}
      {!local && moderate && <span className="flex w-full flex-wrap justify-end gap-1.5">
        <Button size="sm" disabled={!p.isMicrophoneEnabled} aria-label={`Silenciar a ${name}`} onClick={() => act('/mute', 'POST')}>Silenciar</Button>
        <Button size="sm" aria-label={`Sacar a ${name}`} onClick={() => { if (confirm(`¿Sacar a ${name} de la sala?`)) act('', 'DELETE') }}>Sacar</Button>
        {!!rooms.length && <select data-slot="input" className={box + ' h-9 w-auto text-sm pointer-coarse:h-11'} value="" aria-label={`Mover a ${name}`} onChange={(e) => act('/move', 'POST', { to: e.target.value })}>
          <option value="" disabled>Mover a…</option>
          {rooms.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>}
      </span>}
    </li>
  )
}

export function PeopleDialog({ people, me, channelId, moderate, rooms, onClose }: {
  people: Participant[]; me: Participant; channelId: string; moderate: boolean; rooms: Channel[]; onClose: () => void
}) {
  const [error, setError] = useState('')
  return (
    <Dialog title={`En la sala · ${people.length}`} onClose={onClose}>
      <ul className="divide-y divide-line">{people.map((p) => <Person key={p.identity} p={p} local={p === me} channelId={channelId} moderate={moderate} rooms={rooms} onError={setError} />)}</ul>
      <ErrorText>{error}</ErrorText>
    </Dialog>
  )
}
