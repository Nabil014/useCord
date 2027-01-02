// Devices and push-to-talk, and the list of people with their volume and what a moderator can do.
import { Track, type Participant, type RemoteParticipant, type Room } from 'livekit-client'
import { useEffect, useState } from 'react'
import type { Channel } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { Dialog } from '../../ui/Dialog.tsx'

const KINDS = [['audioinput', 'Micrófono'], ['videoinput', 'Cámara'], ['audiooutput', 'Altavoz']] as const
export const keyName = (code: string) => code === 'Space' ? 'Espacio' : code.replace(/^(Key|Digit)/, '')

export interface PushToTalk { enabled: boolean; key: string }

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
          return <p key={kind} className="hint">{label}: {kind === 'audiooutput' ? 'este navegador usa el del sistema.' : 'sin permiso o sin dispositivo.'}</p>
        }
        return (
          <label key={kind}>{label}
            <select defaultValue={localStorage[kind] ?? room.getActiveDevice(kind) ?? ''} onChange={(e) => choose(kind, e.target.value)}>
              {options.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `${label} ${i + 1}`}</option>)}
            </select>
          </label>
        )
      })}
      <label className="check"><input type="checkbox" checked={ptt.enabled} onChange={(e) => onPtt({ ...ptt, enabled: e.target.checked })} />Pulsar para hablar</label>
      {ptt.enabled && <>
        <button type="button" onClick={() => setWaiting(true)} onKeyDown={(e) => {
          if (!waiting) return
          e.preventDefault(); e.stopPropagation()
          if (e.code !== 'Escape' && e.code !== 'Tab') onPtt({ ...ptt, key: e.code })
          setWaiting(false)
        }}>{waiting ? 'Pulsa la tecla…' : `Tecla: ${keyName(ptt.key)} (cambiar)`}</button>
        <p className="hint">Funciona con esta pestaña activa. También puedes mantener pulsado el botón del micrófono.</p>
      </>}
      {error && <p className="error" role="alert">{error}</p>}
    </Dialog>
  )
}

export const volumeOf = (id: string) => Number(localStorage['volume:' + id] ?? 100)
/** What you turned off for yourself about someone. The others still hear and see them. */
export const isOff = (what: 'silenced' | 'novideo', id: string) => localStorage[`${what}:${id}`] === '1'
export const setOff = (what: 'silenced' | 'novideo', id: string, off: boolean) => {
  if (off) localStorage[`${what}:${id}`] = '1'
  else localStorage.removeItem(`${what}:${id}`)
}
/** Applies the volume you chose for someone, to their voice and the sound of their screen. */
export function applyVolume(p: RemoteParticipant) {
  const volume = isOff('silenced', p.identity) ? 0 : volumeOf(p.identity) / 100
  p.setVolume(volume, Track.Source.Microphone)
  p.setVolume(volume, Track.Source.ScreenShareAudio)
}

function Person({ p, local, channelId, moderate, rooms, onError }: {
  p: Participant; local: boolean; channelId: string; moderate: boolean; rooms: Channel[]; onError: (message: string) => void
}) {
  const [volume, setVolume] = useState(() => volumeOf(p.identity))
  const name = p.name || p.identity
  const act = (path: string, method: string, body?: unknown) =>
    api(`/voice/${channelId}/participants/${p.identity}${path}`, { method, body }).then(() => onError(''), (e) => onError(messageOf(e)))
  return (
    <li className="person">
      <Avatar id={p.identity} name={name} />
      <strong>{name}{local && ' (tú)'}</strong>
      {!local && <label className="volume">
        <input type="range" min={0} max={100} step={5} value={volume} aria-label={`Volumen de ${name}`} onChange={(e) => {
          const next = Number(e.target.value)
          setVolume(next)
          localStorage['volume:' + p.identity] = next
          setOff('silenced', p.identity, false) // Moving the volume means you want to hear them.
          applyVolume(p as RemoteParticipant)
        }} />
        <small>{volume}%</small>
      </label>}
      {!local && moderate && <span className="moderate">
        <button type="button" disabled={!p.isMicrophoneEnabled} aria-label={`Silenciar a ${name}`} onClick={() => act('/mute', 'POST')}>Silenciar</button>
        <button type="button" aria-label={`Sacar a ${name}`} onClick={() => { if (confirm(`¿Sacar a ${name} de la sala?`)) act('', 'DELETE') }}>Sacar</button>
        {!!rooms.length && <select value="" aria-label={`Mover a ${name}`} onChange={(e) => act('/move', 'POST', { to: e.target.value })}>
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
      <ul>{people.map((p) => <Person key={p.identity} p={p} local={p === me} channelId={channelId} moderate={moderate} rooms={rooms} onError={setError} />)}</ul>
      {error && <p className="error" role="alert">{error}</p>}
    </Dialog>
  )
}
