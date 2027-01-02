// Each person and each shared screen in the grid.
import { Track, type Participant, type RemoteTrack } from 'livekit-client'
import { useEffect, useRef, type ReactNode } from 'react'
import { personStyle } from '../../lib/people.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { Icon } from '../../ui/Icon.tsx'
import { named } from '../../ui/named.ts'
import { Media } from './Media.tsx'

const { Camera, Microphone, ScreenShare } = Track.Source

/** Someone in the call, with their camera or their photo. */
export function Tile({ participant: p, local, deaf, played, focused, onFocus, silenced, noVideo, actions }: {
  participant: Participant; local: boolean; deaf: boolean; played: string | undefined; focused: boolean; onFocus: () => void
  /** Turned off only for you. */
  silenced: boolean; noVideo: boolean; actions: ReactNode
}) {
  const camera = p.getTrackPublication(Camera)
  const mic = p.getTrackPublication(Microphone)
  const on = camera && !camera.isMuted && !noVideo
  const name = p.name || p.identity
  return (
    <figure className={'tile' + (p.isSpeaking || played ? ' speaking' : '')} style={personStyle(p.identity)}>
      {on && camera.track ? <Media track={camera.track as RemoteTrack} muted className={local ? 'mirror' : ''} /> : <Avatar id={p.identity} name={name} />}
      <figcaption>{(!mic || mic.isMuted) && <span className="muted" role="img" aria-label="Sin micro"><Icon name="micOff" size={15} /></span>}{deaf && <span className="muted" role="img" aria-label="Ensordecido"><Icon name="deaf" size={15} /></span>}{silenced && <span className="muted" role="img" aria-label="No le oyes"><Icon name="voiceOff" size={15} /></span>}{noVideo && <span className="muted" role="img" aria-label="Video oculto para ti"><Icon name="camOff" size={15} /></span>}{name}{local && ' (tú)'}</figcaption>
      {played && <span className="played" role="img" aria-label={`Sonido de ${name}`}>{played}</span>}
      <button className="focus" {...named(focused ? `Quitar foco de ${name}` : `Enfocar a ${name}`)} aria-pressed={focused} onClick={onFocus}><span><Icon name={focused ? 'close' : 'full'} size={16} /></span></button>
      {actions}
    </figure>
  )
}

/** How long someone else's screen plays in the grid before it pauses, to save bandwidth. */
const SCREEN_PAUSE = 30_000

/** A shared screen among the others. Without its track it isn't being downloaded: only its name, or its last frame once paused. */
export function ScreenTile({ participant: p, live, paused, onPause, onFocus }: { participant: Participant; live: boolean; paused: string | undefined; onPause: (frame: string) => void; onFocus: () => void }) {
  const track = live && paused === undefined ? p.getTrackPublication(ScreenShare)?.track : undefined
  const name = p.name || p.identity
  const box = useRef<HTMLElement>(null)
  // Your own screen is never paused: showing it downloads nothing.
  const pauses = live && paused === undefined && !p.isLocal
  useEffect(() => {
    if (!pauses) return
    const timer = setTimeout(() => {
      const video = box.current!.querySelector('video'), canvas = document.createElement('canvas')
      if (video?.videoWidth) {
        canvas.width = 640
        canvas.height = 640 * video.videoHeight / video.videoWidth
        canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height)
      }
      onPause(video?.videoWidth ? canvas.toDataURL('image/jpeg', .7) : '')
    }, SCREEN_PAUSE)
    return () => clearTimeout(timer)
  }, [pauses])
  return (
    <figure className="tile shared" ref={box} style={personStyle(p.identity)}>
      {track ? <Media track={track as RemoteTrack} muted /> : paused ? <img src={paused} alt="" /> : <Icon name="screen" size={28} />}
      {live && paused !== undefined && <span className="paused">En pausa · Pulsa para ver</span>}
      <figcaption>Pantalla de {name}</figcaption>
      <button className="focus" {...named(`Enfocar la pantalla de ${name}`)} onClick={onFocus}><span><Icon name="full" size={16} /></span></button>
    </figure>
  )
}
