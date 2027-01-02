// Your camera as others will see it, before turning it on or changing it: nothing is sent until you confirm.
import type { LocalVideoTrack, Room } from 'livekit-client'
import { useEffect, useRef, useState } from 'react'
import { messageOf } from '../../lib/api.ts'
import { BLUR, blurProcessor } from './blur.ts'

export function CameraDialog({ room, live, blurs, initialBlur, onStart, onClose }: {
  room: Room
  /** The camera is already on: confirming replaces what is being sent. */
  live: boolean
  /** Whether this browser can blur. */
  blurs: boolean; initialBlur: number
  /** Publishes the very track you were looking at. */
  onStart: (track: LocalVideoTrack, blur: number) => Promise<unknown>; onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null), video = useRef<HTMLVideoElement>(null)
  const [chosen, setChosen] = useState<string>(localStorage.videoinput ?? '')
  const [blur, setBlur] = useState(initialBlur)
  const [track, setTrack] = useState<LocalVideoTrack | null>(null)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [using, setUsing] = useState('')
  const [error, setError] = useState('')
  const [starting, setStarting] = useState(false)
  /** The track that now belongs to the call, which closing must not stop. */
  const handed = useRef<LocalVideoTrack | null>(null)
  const radius = blurs ? blur : 0
  useEffect(() => { dialog.current!.showModal() }, [])
  useEffect(() => {
    let stale = false, made: LocalVideoTrack | undefined
    setTrack(null)
    setError('')
    ;(async () => {
      try {
        const [next] = await room.localParticipant.createTracks({ video: chosen ? { deviceId: chosen } : true }) as [LocalVideoTrack]
        made = next
        if (stale) return next.stop()
        if (radius) await next.setProcessor(await blurProcessor(radius))
        if (stale) return next.stop()
        next.attach(video.current!)
        setUsing(await next.getDeviceId(false) ?? '')
        setDevices((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput' && d.deviceId))
        if (!stale) setTrack(next)
      } catch (e) {
        made?.stop() // Never leave the camera's light on.
        if (!stale) setError(e instanceof Error && e.name === 'NotAllowedError' ? 'El navegador no tiene permiso para usar la cámara.' : `No se pudo usar la cámara: ${messageOf(e)}`)
      }
    })()
    return () => {
      stale = true
      if (made && made !== handed.current) made.stop()
    }
  }, [chosen, radius])

  const start = async () => {
    setStarting(true)
    handed.current = track
    try {
      await onStart(track!, blur)
      if (chosen) localStorage.videoinput = chosen
      onClose()
    } catch (e) {
      handed.current = null
      setError(`No se pudo encender la cámara: ${messageOf(e)}`)
      setStarting(false)
    }
  }

  return (
    <dialog ref={dialog} className="camera" onClose={onClose} aria-label="Vista previa de la cámara">
      <form onSubmit={(e) => { e.preventDefault(); start() }}>
        <h2>Vista previa de la cámara</h2>
        <div className="preview">
          <video ref={video} className="mirror" autoPlay playsInline muted aria-label="Vista previa" />
          {!track && !error && <p role="status">Abriendo la cámara…</p>}
        </div>
        {devices.length > 0 && <label>Cámara
          <select value={chosen || using} onChange={(e) => setChosen(e.target.value)}>
            {devices.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Cámara ${i + 1}`}</option>)}
          </select>
        </label>}
        {blurs && <label>Fondo
          <select value={blur} onChange={(e) => setBlur(Number(e.target.value))}>
            <option value={BLUR.none}>Sin desenfoque</option>
            <option value={BLUR.soft}>Desenfoque suave</option>
            <option value={BLUR.strong}>Desenfoque fuerte</option>
          </select>
        </label>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button type="button" onClick={onClose}>Cancelar</button>
          <button className="primary" disabled={!track || starting}>{live ? 'Aplicar cambios' : 'Activar cámara'}</button>
        </div>
      </form>
    </dialog>
  )
}
