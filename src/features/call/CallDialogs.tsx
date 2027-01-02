// Devices and push-to-talk, and the list of people with their volume and what a moderator can do.
import type { Participant, RemoteParticipant, Room } from 'livekit-client'
import { useEffect, useState } from 'react'
import type { Channel } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { Button } from '../../ui/Button.tsx'
import { Dialog } from '../../ui/Dialog.tsx'
import { box, Check, Select } from '../../ui/Field.tsx'
import { ErrorText, Hint } from '../../ui/Text.tsx'
import { keyName, type PushToTalk } from './useMicrophone.ts'
import { applyVolume, setOff, volumeOf } from './volumes.ts'

const KINDS = [['audioinput', 'Micrófono'], ['videoinput', 'Cámara'], ['audiooutput', 'Altavoz']] as const

export function DevicesDialog({ room, ptt, onPtt, onClose }: { room: Room; ptt: PushToTalk; onPtt: (next: PushToTalk) => void; onClose: () => void }) {
  const [devices, setDevices] = useState<MediaDeviceInfo[] | null>(null)
  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const list = () => navigator.mediaDevices.enumerateDevices().then(setDevices)
    list()
    navigator.mediaDevices.addEventListener('devicechange', list)
    return () => navigator.mediaDevices.removeEventListener('devicechange', list)
  }, [])
  const choose = async (kind: MediaDeviceKind, id: string) => {
    setError('')
    try {
      await room.switchActiveDevice(kind, id)
      localStorage[kind] = id
    } catch (e) { setError(`No se pudo usar ese dispositivo: ${messageOf(e)}`) }
  }
  return (
    <Dialog title="Dispositivos" onClose={onClose}>
      {devices && KINDS.map(([kind, label]) => {
        const options = devices.filter((d) => d.kind === kind && d.deviceId)
        if (!options.length) {
          return <Hint key={kind}>{label}: {kind === 'audiooutput' ? 'este navegador usa el del sistema.' : 'sin permiso o sin dispositivo.'}</Hint>
        }
        return (
          <Select key={kind} label={label} defaultValue={localStorage[kind] ?? room.getActiveDevice(kind) ?? ''} onChange={(e) => choose(kind, e.target.value)}>
              {options.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `${label} ${i + 1}`}</option>)}
          </Select>
        )
      })}
      <Check checked={ptt.enabled} onChange={(e) => onPtt({ ...ptt, enabled: e.target.checked })}>Pulsar para hablar</Check>
      {ptt.enabled && <>
        <Button size="sm" className="justify-self-start" onClick={() => setWaiting(true)} onKeyDown={(e) => {
          if (!waiting) return
          e.preventDefault(); e.stopPropagation()
          if (e.code !== 'Escape' && e.code !== 'Tab') onPtt({ ...ptt, key: e.code })
          setWaiting(false)
        }}>{waiting ? 'Pulsa la tecla…' : `Tecla: ${keyName(ptt.key)} (cambiar)`}</Button>
        <Hint>Funciona con esta pestaña activa. También puedes mantener pulsado el botón del micrófono.</Hint>
      </>}
      <ErrorText>{error}</ErrorText>
    </Dialog>
  )
}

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
