// The panel of sounds everyone in the call hears.
import { useEffect, useState } from 'react'
import { BOARD, MAX_SOUND_KB, MAX_SOUND_SECONDS, type BoardSound } from '../../../../shared/schema.ts'
import { api, ApiError, messageOf } from '../../../lib/api.ts'
import type { Subscribe } from '../../../lib/events.ts'
import { Dialog } from '../../../ui/Dialog.tsx'
import { Icon } from '../../../ui/Icon.tsx'
import { boardVolume, secondsOf } from './audio.ts'

const OURS = Object.entries(BOARD).map(([id, sound]) => ({ id, ...sound }))

export function Soundboard({ channelId, me, admin, deaf, subscribe, onAdd }: {
  channelId: string; me: string; admin: boolean; deaf: boolean; subscribe: Subscribe; onAdd: () => void
}) {
  const [sounds, setSounds] = useState<BoardSound[]>([])
  const [volume, setVolume] = useState(boardVolume)
  const [error, setError] = useState('')
  const fail = (e: unknown) => setError(messageOf(e))
  useEffect(() => {
    const load = () => api<BoardSound[]>('/sounds').then(setSounds, fail)
    load()
    return subscribe((e) => {
      if (e.t === 'sounds') setSounds(e.sounds)
      if (e.t === 'reconnected') load()
    })
  }, [])
  const play = (id: string) => api(`/voice/${channelId}/sounds/${id}`, { method: 'POST' }).then(() => setError(''), fail)
  const button = (s: { id: string; name: string; emoji: string }) =>
    <button type="button" className="sound" disabled={deaf} onClick={() => play(s.id)}><span aria-hidden="true">{s.emoji}</span><span>{s.name}</span></button>
  return (
    <section className="board" aria-label="Panel de sonidos">
      <header>
        <h3>Panel de sonidos</h3>
        <button type="button" className="add" onClick={onAdd}><Icon name="plus" size={16} />Añadir</button>
      </header>
      <label>Volumen para ti
        <input type="range" min={0} max={100} step={5} value={volume} aria-label="Volumen del panel de sonidos" onChange={(e) => {
          setVolume(Number(e.target.value))
          localStorage.boardVolume = e.target.value
        }} />
        <small>{volume}%</small>
      </label>
      {deaf && <p className="hint">Vuelve a activar el sonido para usar el panel.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {!!sounds.length && <>
        <h4>Del equipo</h4>
        <ul>{sounds.map((s) => <li key={s.id}>{button(s)}
          {(admin || s.userId === me) && <button type="button" className="icon" aria-label={`Borrar el sonido ${s.name}`} title="Borrar" onClick={() => {
            if (confirm(`¿Borrar el sonido «${s.name}»?`)) api('/sounds/' + s.id, { method: 'DELETE' }).catch(fail)
          }}><Icon name="close" size={16} /></button>}
        </li>)}</ul>
        <h4>De useCord</h4>
      </>}
      <ul>{OURS.map((s) => <li key={s.id}>{button(s)}</li>)}</ul>
    </section>
  )
}

export function AddSoundDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Añadir un sonido" onClose={onClose} onSave={async (data) => {
      const file = data.get('file') as File
      if (file.size > MAX_SOUND_KB * 1024) throw new Error(`El audio supera el límite de ${MAX_SOUND_KB} KB.`)
      if (await secondsOf(file) > MAX_SOUND_SECONDS + 0.2) throw new Error(`El audio dura más de ${MAX_SOUND_SECONDS} segundos. Recórtalo antes de subirlo.`)
      const query = new URLSearchParams({ name: String(data.get('name')), emoji: String(data.get('emoji')) })
      const res = await fetch('/api/sounds?' + query, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: file })
      if (!res.ok) throw new ApiError(res.status, (await res.json().catch(() => ({}))).error ?? 'No se pudo subir el sonido.')
    }}>
      <label>Nombre del sonido<input name="name" maxLength={24} required autoFocus /></label>
      <label>Emoji<input name="emoji" defaultValue="🔊" maxLength={16} required /></label>
      <label>Archivo de audio<input name="file" type="file" accept=".mp3,.wav,.ogg,audio/mpeg,audio/wav,audio/ogg" required /></label>
      <p className="hint">MP3, WAV u OGG, hasta {MAX_SOUND_SECONDS} segundos y {MAX_SOUND_KB} KB. Lo podrá usar todo el equipo.</p>
    </Dialog>
  )
}
