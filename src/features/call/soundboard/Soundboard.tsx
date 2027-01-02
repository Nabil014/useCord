// The panel of sounds everyone in the call hears.
import { useEffect, useState } from 'react'
import { BOARD, MAX_SOUND_KB, MAX_SOUND_SECONDS, type BoardSound } from '../../../../shared/schema.ts'
import { api, ApiError, messageOf } from '../../../lib/api.ts'
import type { Subscribe } from '../../../lib/events.ts'
import { Dialog } from '../../../ui/Dialog.tsx'
import { Button, IconButton } from '../../../ui/Button.tsx'
import { cn } from '../../../ui/cn.ts'
import { Field, FileField } from '../../../ui/Field.tsx'
import { Icon } from '../../../ui/Icon.tsx'
import { ErrorText, Hint } from '../../../ui/Text.tsx'
import { boardVolume, secondsOf } from './audio.ts'

const OURS = Object.entries(BOARD).map(([id, sound]) => ({ id, ...sound }))

export function Soundboard({ channelId, me, admin, deaf, subscribe, side, onAdd }: {
  /** In the sidebar's panel, which is narrower than it. */
  side: boolean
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
    <button data-slot="button" type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 text-left text-sm font-semibold hover:bg-high" disabled={deaf} onClick={() => play(s.id)}><span aria-hidden="true" className="text-lg">{s.emoji}</span><span className="truncate">{s.name}</span></button>
  const list = 'grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-2', item = 'flex min-w-0 items-center rounded-lg bg-raised', title = 'text-sm font-semibold text-dim'
  return (
    <section className={cn('absolute bottom-[calc(100%+8px)] z-5 grid max-h-[min(440px,55dvh)] gap-3 overflow-y-auto rounded-2xl border border-line bg-rail p-4 text-left shadow-pop',
      side ? 'left-0 w-[min(440px,calc(100vw-40px))]' : 'left-1/2 w-[min(440px,100%)] -translate-x-1/2')} aria-label="Panel de sonidos">
      <header className="flex items-center justify-between">
        <h3 className="text-base font-bold">Panel de sonidos</h3>
        <Button size="sm" onClick={onAdd}><Icon name="plus" size={16} />Añadir</Button>
      </header>
      <label className="flex items-center gap-2.5 text-sm text-dim">Volumen para ti
        <input data-slot="input" className="h-9 min-w-0 flex-1 accent-live pointer-coarse:h-11" type="range" min={0} max={100} step={5} value={volume} aria-label="Volumen del panel de sonidos" onChange={(e) => {
          setVolume(Number(e.target.value))
          localStorage.boardVolume = e.target.value
        }} />
        <small className="w-10 text-right tabular-nums">{volume}%</small>
      </label>
      {deaf && <Hint>Vuelve a activar el sonido para usar el panel.</Hint>}
      <ErrorText>{error}</ErrorText>
      {!!sounds.length && <>
        <h4 className={title}>Del equipo</h4>
        <ul className={list}>{sounds.map((s) => <li key={s.id} className={item}>{button(s)}
          {(admin || s.userId === me) && <IconButton icon="close" size={16} label={`Borrar el sonido ${s.name}`} title="Borrar" className="hover:bg-high" onClick={() => {
            if (confirm(`¿Borrar el sonido «${s.name}»?`)) api('/sounds/' + s.id, { method: 'DELETE' }).catch(fail)
          }} />}
        </li>)}</ul>
        <h4 className={title}>De useCord</h4>
      </>}
      <ul className={list}>{OURS.map((s) => <li key={s.id} className={item}>{button(s)}</li>)}</ul>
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
      <Field label="Nombre del sonido" name="name" maxLength={24} required autoFocus />
      <Field label="Emoji" name="emoji" defaultValue="🔊" maxLength={16} required />
      <FileField label="Archivo de audio" name="file" type="file" accept=".mp3,.wav,.ogg,audio/mpeg,audio/wav,audio/ogg" required
        hint={<>MP3, WAV u OGG, hasta {MAX_SOUND_SECONDS} segundos y {MAX_SOUND_KB} KB. Lo podrá usar todo el equipo.</>} />
    </Dialog>
  )
}
