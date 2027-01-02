import {
  ConnectionState, DisconnectReason, Room, RoomEvent, Track, VideoPreset, VideoPresets,
  type LocalTrack, type LocalVideoTrack, type Participant, type RemoteTrack,
} from 'livekit-client'
import { useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Channel, User } from '../shared/schema.ts'
import type { Transcribing } from '../shared/transcription.ts'
import { api, messageOf } from './api.ts'
import { BLUR, blurProcessor, canBlur } from './blur.ts'
import { CameraDialog } from './CameraDialog.tsx'
import type { Subscribe } from './App.tsx'
import { applyVolume, DevicesDialog, isOff, keyName, PeopleDialog, setOff, volumeOf, type PushToTalk } from './CallDialogs.tsx'
import { createPortal } from 'react-dom'
import { Icon } from './Icon.tsx'
import { keepOrder, promote, tileWidth } from './layout.ts'
import { Avatar, personStyle, ShowProfile } from './Person.tsx'
import type { Live } from './Sidebar.tsx'
import { AddSoundDialog, Soundboard } from './Soundboard.tsx'
import { boardSeconds, boardVolume, playBoard, stopBoard } from './soundboard.ts'
import { play } from './sounds.ts'
import { LivePanel } from './transcription/LivePanel.tsx'
import { Subtitles } from './transcription/Subtitles.tsx'
import { TranscriptionBar } from './transcription/TranscriptionBar.tsx'
import { useLive } from './transcription/useLive.ts'
import { useTranscription } from './transcription/useTranscription.ts'
import { publishMuted, usePushToTalk } from './usePushToTalk.ts'

const { Camera, Microphone, ScreenShare, ScreenShareAudio } = Track.Source
const M = 1_000_000

// `motion` keeps the frame rate and gives up sharpness when bandwidth runs short; `detail` is the reverse.
interface Quality { label: string; width: number; height: number; fps: number; rate: number; hint: 'detail' | 'motion' }
export const SCREEN = {
  low: { label: 'Ahorro de datos', width: 1280, height: 720, fps: 30, rate: 2 * M, hint: 'detail' },
  hd: { label: 'Normal', width: 1920, height: 1080, fps: 30, rate: 5 * M, hint: 'detail' },
  game: { label: 'Juegos y video', width: 1920, height: 1080, fps: 60, rate: 9 * M, hint: 'motion' },
  text: { label: 'Texto y código', width: 2560, height: 1440, fps: 15, rate: 5 * M, hint: 'detail' },
  max: { label: 'Máxima', width: 2560, height: 1440, fps: 60, rate: 15 * M, hint: 'motion' },
} satisfies Record<string, Quality>
type Preset = keyof typeof SCREEN
const isPreset = (id: string): id is Preset => Object.hasOwn(SCREEN, id)

const SCREEN_PERMISSION = 3 // LiveKit's protocol number for a shared screen.
/** The server's permission reaches the room a moment after its answer reaches us. */
async function screenAllowed(room: Room) {
  for (let i = 0; i < 100; i++) {
    if (room.localParticipant.permissions?.canPublishSources.includes(SCREEN_PERMISSION)) return
    await new Promise((r) => setTimeout(r, 50))
  }
  throw new Error('El servidor no dio permiso a tiempo.')
}

const REASONS: Partial<Record<DisconnectReason, string>> = {
  [DisconnectReason.DUPLICATE_IDENTITY]: 'Entraste a esta sala desde otra ventana.',
  [DisconnectReason.PARTICIPANT_REMOVED]: 'Te han sacado de la sala.',
  [DisconnectReason.ROOM_DELETED]: 'La sala se ha borrado.',
}

function Media({ track, muted, className }: { track: LocalTrack | RemoteTrack; muted?: boolean; className?: string }) {
  const ref = useRef<HTMLMediaElement>(null)
  useEffect(() => {
    const el = ref.current!
    track.attach(el)
    return () => { track.detach(el) }
  }, [track])
  return track.kind === 'audio' ? <audio ref={ref as React.RefObject<HTMLAudioElement>} autoPlay />
    : <video ref={ref as React.RefObject<HTMLVideoElement>} className={className} autoPlay playsInline muted={muted} />
}

function Tile({ participant: p, local, deaf, played, focused, onFocus, silenced, noVideo, actions }: {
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
function ScreenTile({ participant: p, live, paused, onPause, onFocus }: { participant: Participant; live: boolean; paused: string | undefined; onPause: (frame: string) => void; onFocus: () => void }) {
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

/** For buttons that only show an icon. */
const named = (name: string) => ({ 'aria-label': name, title: name })

/** What is really being sent or received, not what was asked for. */
function Stats({ track }: { track: LocalTrack | RemoteTrack }) {
  const [text, setText] = useState('')
  useEffect(() => {
    let last: { bytes: number; at: number } | null = null
    const timer = setInterval(async () => {
      const report = await track.getRTCStatsReport()
      if (!report) return
      let best: RTCOutboundRtpStreamStats & RTCInboundRtpStreamStats | null = null, bytes = 0, at = 0
      for (const s of report.values()) {
        if ((s.type !== 'outbound-rtp' && s.type !== 'inbound-rtp') || s.kind !== 'video') continue
        bytes += s.bytesSent ?? s.bytesReceived ?? 0
        at = s.timestamp
        if (s.frameHeight && (!best || s.frameHeight > best.frameHeight!)) best = s
      }
      const rate = last && at > last.at ? ((bytes - last.bytes) * 8) / (at - last.at) / 1000 : null
      last = { bytes, at }
      if (best && rate !== null) setText(`${best.frameWidth}×${best.frameHeight} · ${Math.round(best.framesPerSecond ?? 0)} fps · ${Math.max(0, rate).toFixed(1)} Mbps`)
    }, 2000)
    return () => clearInterval(timer)
  }, [track])
  return text && <span className="quality">{text}</span>
}

/** The shared screen, with the shape of what is shared: a window can have any, and change it while it is shared. */
function Screen({ track, children }: { track: LocalTrack | RemoteTrack | undefined; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [ratio, setRatio] = useState(16 / 9)
  useEffect(() => {
    const video = box.current!.querySelector('video')
    if (!video) return
    const fit = () => { if (video.videoWidth && video.videoHeight) setRatio(video.videoWidth / video.videoHeight) }
    fit()
    video.addEventListener('resize', fit)
    return () => video.removeEventListener('resize', fit)
  }, [track])
  return (
    <div className="screen" ref={box} style={{ '--ratio': ratio } as CSSProperties}>
      {track && <><Media track={track} muted /><Stats track={track} /></>}
      {children}
    </div>
  )
}

interface CallProps {
  /** Places in the sidebar for the call's panel, and for the microphone and sound beside your name. */
  panel: HTMLElement | null; voice: HTMLElement | null
  channelId: string; name: string; visible: boolean; onShow: () => void; onLeave: (message?: string) => void
  user: User; subscribe: Subscribe
  /** Who is talking, muted or sharing, for the channel list. */
  onPeople: (people: Record<string, Live>) => void
  /** Your own microphone, sound and camera, for those outside the room. */
  entry: { muted: boolean; deaf: boolean }
  onMedia: (media: { muted: boolean; deaf: boolean; camera: boolean }) => void
  /** Who has their sound off. */
  deafened: string[]
  /** Administrators moderate, except in private calls. */
  moderate: boolean
  /** Where a moderator can move people. */
  rooms: Channel[]
  /** Opens your private conversation with them. */
  onMessage: (userId: string) => void
  /** The transcript being taken in this room, if any, and names for it. */
  transcribing: Transcribing | undefined
  nameOf: (userId: string) => string
  /** You ended the transcript: its message is on the way. */
  onTranscriptEnd: () => void
}

const saved = (kind: MediaDeviceKind): string | undefined => localStorage[kind] || undefined
const savedPtt = (): PushToTalk => ({ enabled: localStorage.ptt === '1', key: localStorage.pttKey || 'Space' })

export function Call({ panel, voice, channelId, name, visible, onShow, onLeave, user, subscribe, onPeople, entry, onMedia, deafened, moderate, rooms, onMessage, transcribing, nameOf, onTranscriptEnd }: CallProps) {
  const showProfile = useContext(ShowProfile)
  // Dynacast stops sending the sizes nobody watches; adaptiveStream asks for the size each tile needs.
  const room = useMemo(() => new Room({
    adaptiveStream: { pixelDensity: 'screen' },
    dynacast: true,
    audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(saved('audioinput') && { deviceId: saved('audioinput')! }) },
    videoCaptureDefaults: { resolution: VideoPresets.h720.resolution, ...(saved('videoinput') && { deviceId: saved('videoinput')! }) },
    ...(saved('audiooutput') && { audioOutput: { deviceId: saved('audiooutput')! } }),
    publishDefaults: { videoEncoding: VideoPresets.h720.encoding, videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360] },
  }), [])
  const [, refresh] = useState(0)
  const [order, setOrder] = useState<string[]>([])
  const [page, setPage] = useState(0)
  const [perPage, setPerPage] = useState(() => Number(localStorage.perPage) || (innerWidth < 700 ? 4 : 16))
  const [preset, setPreset] = useState<Preset>(() => (isPreset(localStorage.screen ?? '') ? localStorage.screen as Preset : 'game'))
  const [error, setError] = useState('')
  /** The key of the tile in the big space; without one, everything is in the grid. */
  const [focusKey, setFocusKey] = useState<string | null>(null)
  const lastScreen = useRef('')
  const [blur, setBlur] = useState(() => Number(localStorage.backgroundBlur) || BLUR.none)
  const [menu, setMenu] = useState<{ place: 'call' | 'side'; kind: 'cam' | 'share' } | null>(null)
  const menuBox = useRef<HTMLSpanElement>(null)
  const [blurs, setBlurs] = useState(false)
  useEffect(() => { canBlur().then(setBlurs) }, [])
  const [busy, setBusy] = useState(false)
  const [area, setArea] = useState({ width: 1, height: 1 })
  const grid = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null)
  const lastSpoke = useRef<Record<string, number>>({})
  const firstPage = useRef(perPage)
  const [ptt, setPtt] = useState(savedPtt)
  const [dialog, setDialog] = useState<'devices' | 'people' | 'camera' | 'sound' | null>(null)
  const [joined, setJoined] = useState(false)
  /** The microphone was opened, or couldn't be: from here on, off means muted. */
  const [tried, setTried] = useState(false)
  const [deaf, setDeaf] = useState(entry.deaf)
  const micBefore = useRef(!entry.muted)
  const talk = usePushToTalk(room, ptt.enabled && joined && !deaf, ptt.key)
  const changePtt = (next: PushToTalk) => {
    localStorage.ptt = next.enabled ? '1' : '0'
    localStorage.pttKey = next.key
    setPtt(next)
  }

  useEffect(() => {
    let stopped = false, queued = false, connected = false
    // Big calls fire many events at once: draw them together.
    const update = () => {
      if (queued) return
      queued = true
      setTimeout(() => {
        queued = false
        if (stopped) return
        setOrder((o) => keepOrder(o, [...room.remoteParticipants.keys()]))
        refresh((n) => n + 1)
      }, 100)
    }
    const E = RoomEvent
    for (const e of [E.ParticipantConnected, E.ParticipantDisconnected, E.TrackPublished, E.TrackUnpublished, E.TrackSubscribed,
      E.TrackUnsubscribed, E.TrackMuted, E.TrackUnmuted, E.LocalTrackPublished, E.LocalTrackUnpublished,
      E.ConnectionStateChanged, E.AudioPlaybackStatusChanged] as const) room.on(e, update)
    // Also covers the browser's own "stop sharing" button: the slot is freed for someone else.
    room.on(E.LocalTrackUnpublished, (pub) => {
      if (pub.source === ScreenShare) api(`/voice/${channelId}/screen`, { method: 'DELETE' }).catch(() => {})
    })
    room.on(E.ActiveSpeakersChanged, (speakers) => {
      const ids = speakers.filter((p) => !p.isLocal).map((p) => p.identity)
      for (const id of ids) lastSpoke.current[id] = Date.now()
      setOrder((o) => promote(o, ids, lastSpoke.current, firstPage.current))
      update()
    })
    room.on(E.Disconnected, (reason) => {
      if (!stopped) onLeave((reason !== undefined ? REASONS[reason] : undefined) ?? (reason === DisconnectReason.CLIENT_INITIATED ? '' : 'Se perdió la conexión con la sala.'))
    })
    // Only what happens while you are inside: not who was already there, nor everyone "leaving" when you go.
    const hear = (name: Parameters<typeof play>[0]) => { if (connected && !stopped && room.state === ConnectionState.Connected) play(name) }
    room.on(E.ParticipantConnected, () => hear('join'))
    room.on(E.ParticipantDisconnected, () => hear('leave'))
    for (const [event, name] of [[E.TrackPublished, 'screenOn'], [E.TrackUnpublished, 'screenOff'],
      [E.LocalTrackPublished, 'screenOn'], [E.LocalTrackUnpublished, 'screenOff']] as const) {
      room.on(event, (pub: { source: Track.Source }) => { if (pub.source === ScreenShare) hear(name) })
    }
    for (const [event, name] of [[E.TrackMuted, 'mute'], [E.TrackUnmuted, 'unmute']] as const) {
      // Not with push to talk, where the microphone opens and closes all the time.
      room.on(event, (pub, who) => { if (who.isLocal && pub.source === Microphone && !savedPtt().enabled) hear(name) })
    }
    ;(async () => {
      try {
        const { url, token } = await api<{ url: string; token: string }>(`/voice/${channelId}/token`, { method: 'POST' })
        if (stopped) return
        // Subscriptions are chosen below, so a call of 100 doesn't download 100 cameras.
        await room.connect(url, token, { autoSubscribe: false })
        if (stopped) return room.disconnect()
        connected = true
        play('join')
        update()
      } catch (e) {
        if (!stopped) onLeave(`No se pudo entrar a la sala: ${messageOf(e)}`)
        return
      }
      try {
        if (savedPtt().enabled) await publishMuted(room, room.options.audioCaptureDefaults!)
        else if (!entry.muted && !entry.deaf) await room.localParticipant.setMicrophoneEnabled(true)
        if (!stopped) setJoined(true)
      } catch (e) {
        if (!stopped) setError(e instanceof Error && e.name === 'NotAllowedError' ? 'Sin permiso para el micrófono: puedes escuchar, pero no hablar.' : `No se pudo usar el micrófono: ${messageOf(e)}`)
      }
      if (!stopped) setTried(true)
      update()
    })()
    return () => {
      if (connected) play('leave')
      stopped = true
      room.disconnect()
    }
  }, [room, channelId])

  const everyone: Participant[] = [room.localParticipant, ...order.flatMap((id) => room.remoteParticipants.get(id) ?? [])]
  const screens = everyone.filter((p) => p.getTrackPublication(ScreenShare))
  const items = [
    ...screens.map((p) => ({ p, screen: true, key: `screen:${p.identity}` })),
    ...everyone.map((p) => ({ p, screen: false, key: `person:${p.identity}` })),
  ]
  // The person or screen in focus takes the big space; the rest stay in a strip.
  const focused = items.find((i) => i.key === focusKey)
  const shown = focused?.screen ? focused.p : undefined
  const screenPub = shown?.getTrackPublication(ScreenShare)
  // Only one screen is heard: the last one you focused, also from the grid.
  if (shown) lastScreen.current = shown.identity
  const heard = screens.find((p) => p.identity === lastScreen.current) ?? screens[0]
  // Whoever or whatever was in focus is gone: back to the grid, also if they return.
  useEffect(() => { if (focusKey && !focused) setFocusKey(null) })
  const others = items.filter((i) => i !== focused)
  const staged = !!focused
  /** Screens paused in the grid, by track, with their last frame. Leaving the grid starts the time over. */
  const [paused, setPaused] = useState<Record<string, string>>({})
  useEffect(() => { if (staged || !visible) setPaused({}) }, [staged, visible])
  const tiles = staged ? Math.min(perPage, 6) : perPage
  firstPage.current = Math.max(0, tiles - 1 - others.filter((i) => i.screen).length) // Screens go first, then you.
  const pages = Math.max(1, Math.ceil(others.length / tiles))
  const at = Math.min(page, pages - 1)
  const onPage = others.slice(at * tiles, (at + 1) * tiles)

  useEffect(() => { for (const p of room.remoteParticipants.values()) applyVolume(p) })

  /** Whose sound from the soundboard is playing: they are marked as if they were talking. */
  const [played, setPlayed] = useState<Record<string, { emoji: string }>>({})
  const people = JSON.stringify(Object.fromEntries(everyone.filter((p) => p.identity).map((p): [string, Live] => [p.identity,
    { muted: !p.isMicrophoneEnabled, camera: p.isCameraEnabled, speaking: p.isSpeaking || p.identity in played, sharing: !!p.getTrackPublication(ScreenShare) }])))
  useEffect(() => onPeople(JSON.parse(people)), [people])
  // With push to talk the microphone is closed most of the time: that isn't being muted.
  const muted = deaf || (!ptt.enabled && (tried ? !room.localParticipant.isMicrophoneEnabled : entry.muted))
  const camera = room.localParticipant.isCameraEnabled
  useEffect(() => onMedia({ muted, deaf, camera }), [muted, deaf, camera])
  const transcription = useTranscription({
    channelId, userId: user.id, active: transcribing, onError: setError, onStop: onTranscriptEnd,
    track: room.localParticipant.isMicrophoneEnabled ? room.localParticipant.getTrackPublication(Microphone)?.track?.mediaStreamTrack : undefined,
    context: { chat: name, people: everyone.flatMap((p) => (p.name ? [p.name] : [])) },
  })
  const live = useLive(channelId, transcribing?.id, subscribe)
  /** The panel with the text: open where there is room for it beside the call. */
  const [showText, setShowText] = useState(() => innerWidth > 1180)

  // Everyone's microphone, the cameras on this page or in focus, and the screen in focus or those in the grid.
  useEffect(() => {
    const wanted = new Set(visible ? [...onPage.filter((i) => !i.screen || !staged), ...(focused ? [focused] : [])].map((i) => i.key) : [])
    for (const p of room.remoteParticipants.values()) {
      for (const pub of p.trackPublications.values()) {
        const want = pub.source === Camera ? wanted.has(`person:${p.identity}`) && !isOff('novideo', p.identity)
          : pub.source === ScreenShare ? wanted.has(`screen:${p.identity}`) && (staged || !(pub.trackSid in paused))
            : pub.source === ScreenShareAudio ? p === heard : true
        if (pub.isDesired !== want) pub.setSubscribed(want)
      }
    }
  })

  useEffect(() => {
    if (!grid.current) return
    // Hidden it measures nothing: keep the last size, so the tiles don't come back tiny.
    const watch = new ResizeObserver(([e]) => e?.contentRect.width && setArea({ width: e.contentRect.width, height: e.contentRect.height }))
    watch.observe(grid.current)
    return () => watch.disconnect()
  }, [])

  const act = useCallback(async (work: () => Promise<unknown>, what: string) => {
    setBusy(true)
    setError('')
    try { await work() } catch (e) {
      const denied = e instanceof Error && e.name === 'NotAllowedError'
      if (!(what === 'la pantalla' && denied)) { // The person closed the picker.
        setError(denied ? `El navegador no tiene permiso para usar ${what}.` : `No se pudo usar ${what}: ${messageOf(e)}`)
      }
    }
    setBusy(false)
    refresh((n) => n + 1)
  }, [])

  const me = room.localParticipant
  const sharing = me.isScreenShareEnabled
  // Turning it on goes through a preview; turning it off drops the track, so the next one starts clean.
  const toggleCamera = () => {
    if (!me.isCameraEnabled) return setDialog('camera')
    act(async () => me.unpublishTrack(me.getTrackPublication(Camera)!.track as LocalVideoTrack), 'la cámara')
  }
  const saveBlur = (radius: number) => {
    localStorage.backgroundBlur = radius
    setBlur(radius)
  }
  const startCamera = async (track: LocalVideoTrack, radius: number) => {
    const old = me.getTrackPublication(Camera)?.track as LocalVideoTrack | undefined
    if (old) await me.unpublishTrack(old)
    await me.publishTrack(track)
    saveBlur(radius)
    refresh((n) => n + 1)
  }
  // From the menu, on the camera that is already on; off, it is only remembered for the next time.
  const toggleBlur = () => act(async () => {
    const next = blur ? BLUR.none : BLUR.strong
    const track = me.getTrackPublication(Camera)?.track as LocalVideoTrack | undefined
    if (track) {
      if (next) await track.setProcessor(await blurProcessor(next))
      else await track.stopProcessor()
    }
    saveBlur(next)
  }, 'el desenfoque')
  useEffect(() => {
    if (!menu) return
    const outside = (e: PointerEvent) => { if (!menuBox.current?.contains(e.target as Node)) setMenu(null) }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(null) }
    addEventListener('pointerdown', outside)
    addEventListener('keydown', escape)
    return () => { removeEventListener('pointerdown', outside); removeEventListener('keydown', escape) }
  }, [menu])
  // The soundboard: heard also while you look at something else, and its emoji shows on whoever played it.
  /** Which of the two buttons opened it: the call's or the sidebar's. */
  const [board, setBoard] = useState<'call' | 'side' | null>(null)
  const boardPlace = useRef<'call' | 'side'>('call')
  const boardBox = useRef<HTMLSpanElement>(null)
  const deafNow = useRef(deaf)
  deafNow.current = deaf
  useEffect(() => {
    let stopped = false
    const off = subscribe((e) => {
      if (e.t !== 'sound' || e.channelId !== channelId) return
      // Someone you turned down is turned down here too.
      const volume = (boardVolume() / 100) * (e.userId === user.id ? 1 : isOff('silenced', e.userId) ? 0 : volumeOf(e.userId) / 100)
      playBoard(e.id, volume, () => !stopped && !deafNow.current).catch(() => {}) // Deleted meanwhile.
      const now = { emoji: e.emoji }
      setPlayed((all) => ({ ...all, [e.userId]: now }))
      const clear = () => setPlayed(({ [e.userId]: shown, ...rest }) => (shown && shown !== now ? { ...rest, [e.userId]: shown } : rest))
      boardSeconds(e.id).catch(() => 1).then((seconds) => setTimeout(clear, Math.max(1, seconds) * 1000))
    })
    return () => { stopped = true; off(); stopBoard() }
  }, [channelId])
  useEffect(() => { if (deaf) stopBoard() }, [deaf])
  useEffect(() => {
    if (!board) return
    const outside = (e: PointerEvent) => { if (!boardBox.current?.contains(e.target as Node)) setBoard(null) }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setBoard(null) }
    addEventListener('pointerdown', outside)
    addEventListener('keydown', escape)
    return () => { removeEventListener('pointerdown', outside); removeEventListener('keydown', escape) }
  }, [board])
  const share = async () => {
    if (sharing) return me.setScreenShareEnabled(false)
    const q = SCREEN[preset]
    await api(`/voice/${channelId}/screen`, { method: 'POST' })
    await screenAllowed(room)
    const publish = () => me.setScreenShareEnabled(true, {
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      resolution: { width: q.width, height: q.height, frameRate: q.fps },
      contentHint: q.hint,
      systemAudio: 'include',
      surfaceSwitching: 'include',
    }, {
      videoCodec: 'h264', // Can use the graphics hardware; check the encoder on each platform (see test/performance/load.ts).
      screenShareEncoding: { maxBitrate: q.rate, maxFramerate: q.fps },
      // A lighter copy for people on slow connections.
      screenShareSimulcastLayers: q.height <= 720 ? [] : [new VideoPreset(1280, 720, 1.5 * M, Math.min(30, q.fps))],
      degradationPreference: q.hint === 'motion' ? 'maintain-framerate' : 'maintain-resolution',
      audioPreset: { maxBitrate: 128_000 }, dtx: false, forceStereo: true,
    })
    try { await publish() } catch (e) {
      await api(`/voice/${channelId}/screen`, { method: 'DELETE' }).catch(() => {}) // The picker was closed.
      throw e
    }
  }

  // As in Discord: turning your sound off closes the microphone too, and turning it back on restores it.
  const toggleDeaf = () => act(async () => {
    if (!deaf) {
      micBefore.current = me.isMicrophoneEnabled
      setDeaf(true)
      if (me.isMicrophoneEnabled) await me.setMicrophoneEnabled(false)
    } else {
      setDeaf(false)
      if (micBefore.current && !ptt.enabled) await me.setMicrophoneEnabled(true)
    }
  }, 'el micrófono')
  const toggleMic = () => act(async () => {
    setDeaf(false) // Speaking again means listening again.
    await me.setMicrophoneEnabled(!me.isMicrophoneEnabled)
  }, 'el micrófono')

  const toggleOff = (what: 'silenced' | 'novideo', id: string) => {
    setOff(what, id, !isOff(what, id))
    refresh((n) => n + 1) // The effects above apply it.
  }
  /** What you can do with someone, over their tile. */
  const personActions = (p: Participant) => {
    const id = p.identity, name = p.name || id
    const silenced = isOff('silenced', id), noVideo = isOff('novideo', id)
    return (
      <div className="person-actions" role="group" aria-label={`Acciones para ${name}`}>
        <button {...named(silenced ? `Volver a oír a ${name}` : `Dejar de oír a ${name}`)} aria-pressed={silenced} onClick={() => toggleOff('silenced', id)}><Icon name={silenced ? 'voiceOff' : 'voice'} size={16} /></button>
        {(noVideo || p.isCameraEnabled) && <button {...named(noVideo ? `Mostrar el video de ${name}` : `Ocultar el video de ${name}`)} aria-pressed={noVideo} onClick={() => toggleOff('novideo', id)}><Icon name={noVideo ? 'camOff' : 'cam'} size={16} /></button>}
        <button {...named(`Enviar mensaje a ${name}`)} onClick={() => onMessage(id)}><Icon name="chat" size={16} /></button>
        <button {...named(`Ver perfil de ${name}`)} onClick={() => showProfile(id)}><Icon name="user" size={16} /></button>
      </div>
    )
  }

  const state = room.state
  const tile = ({ p, screen, key }: typeof items[number]) => screen
    ? <ScreenTile key={key} participant={p} live={!staged} paused={paused[p.getTrackPublication(ScreenShare)!.trackSid]}
      onPause={(frame) => setPaused((all) => ({ ...all, [p.getTrackPublication(ScreenShare)!.trackSid]: frame }))} onFocus={() => setFocusKey(key)} />
    : <Tile key={key} participant={p} local={p === me} deaf={p === me ? deaf : deafened.includes(p.identity)}
    played={played[p.identity]?.emoji}
    focused={key === focusKey} onFocus={() => setFocusKey(key === focusKey ? null : key)}
    silenced={p !== me && isOff('silenced', p.identity)} noVideo={p !== me && isOff('novideo', p.identity)} actions={p !== me && personActions(p)} />
  const audio = [...room.remoteParticipants.values()].flatMap((p) => [...p.trackPublications.values()]).filter((t) => t.kind === 'audio' && t.track)
  /** The microphone and the sound: in the call's own controls and beside your name. */
  const voiceButtons = (kind = '', size = 23) => <>
    {ptt.enabled
      ? <button className={kind + (me.isMicrophoneEnabled ? 'on' : 'off')} {...named(`Mantén para hablar (${keyName(ptt.key)})`)} aria-pressed={me.isMicrophoneEnabled} disabled={deaf}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); talk(true) }} onPointerUp={() => talk(false)} onPointerCancel={() => talk(false)}>
        <Icon name={me.isMicrophoneEnabled ? 'mic' : 'micOff'} size={size} />
      </button>
      : <button className={kind + (me.isMicrophoneEnabled ? '' : 'off')} {...named(me.isMicrophoneEnabled ? 'Silenciar' : 'Activar micro')} disabled={busy} onClick={toggleMic}>
        <Icon name={me.isMicrophoneEnabled ? 'mic' : 'micOff'} size={size} />
      </button>}
    <button className={kind + (deaf ? 'off' : '')} {...named(deaf ? 'Dejar de ensordecer' : 'Ensordecer')} disabled={busy} onClick={toggleDeaf}>
      <Icon name={deaf ? 'deaf' : 'headphones'} size={size} />
    </button>
  </>
  const mediaButtons = (place: 'call' | 'side', size = 23) => {
    const split = (kind: 'cam' | 'share', label: string, button: ReactNode, options: ReactNode) => {
      const open = menu?.place === place && menu.kind === kind
      return (
        <span className={`split ${kind}`} ref={open ? menuBox : undefined}>
          {button}
          <button className="more" {...named(label)} aria-expanded={open} disabled={busy || (kind === 'share' && sharing)}
            onClick={() => setMenu(open ? null : { place, kind })}>
            <Icon name="down" size={14} />
          </button>
          {open && <span className="menu">{options}</span>}
        </span>
      )
    }
    return <>
      {split('cam', 'Opciones de cámara',
        <button className={me.isCameraEnabled ? 'on' : ''} {...named(me.isCameraEnabled ? 'Apagar cámara' : 'Encender cámara')} disabled={busy}
          onClick={() => { setMenu(null); toggleCamera() }}><Icon name="cam" size={size} /></button>,
        <>
          <button onClick={() => { setMenu(null); setDialog('camera') }}>Vista previa de la cámara</button>
          {blurs && <label><input type="checkbox" checked={!!blur} onChange={toggleBlur} />Desenfocar fondo</label>}
        </>)}
      {split('share', 'Resolución de la pantalla compartida',
        <button className={sharing ? 'on' : ''} {...named(sharing ? 'Dejar de compartir' : 'Compartir pantalla')} disabled={busy}
          onClick={() => { setMenu(null); act(share, 'la pantalla') }}><Icon name="screen" size={size} /></button>,
        Object.entries(SCREEN).map(([id, q]) => (
          <button key={id} value={id} title={q.label} aria-pressed={preset === id} onClick={() => {
            if (!isPreset(id)) return
            menuBox.current?.querySelector<HTMLButtonElement>('.more')?.focus()
            setMenu(null)
            setPreset(id)
            localStorage.screen = id
          }}>
            {q.height}p · {q.fps} fps {preset === id && <span aria-hidden="true">✓</span>}
          </button>
        )))}
    </>
  }
  const moreButtons = (place: 'call' | 'side', size = 23) => <>
    <span ref={board === place ? boardBox : undefined}>
      <button className={board === place ? 'on' : ''} {...named('Sonidos')} aria-expanded={board === place} onClick={() => setBoard(board === place ? null : place)}><Icon name="board" size={size} /></button>
      {board === place && <Soundboard channelId={channelId} me={user.id} admin={!!user.admin} deaf={deaf} subscribe={subscribe} onAdd={() => { boardPlace.current = place; setBoard(null); setDialog('sound') }} />}
    </span>
    <button {...named('Dispositivos')} onClick={() => setDialog('devices')}><Icon name="settings" size={size} /></button>
  </>
  const controls = (
    <div className="controls">
      {voiceButtons()}
      {visible && <>
        {mediaButtons('call')}
        {moreButtons('call')}
        {transcription.canStart && <button className="labelled" title="Pasar a texto lo que se hable" disabled={state !== ConnectionState.Connected} onClick={transcription.start}><Icon name="transcript" size={23} />Transcribir</button>}
      </>}
      <button className="danger" {...named('Salir')} onClick={() => onLeave()}><Icon name="hang" size={23} /></button>
    </div>
  )

  return (
    <div className={'call' + (visible ? '' : ' docked')}>
      {!deaf && audio.map((t) => <Media key={t.trackSid} track={t.track as RemoteTrack} />)}
      {error && <p className="notice" role="alert">{error}<button className="icon" aria-label="Cerrar aviso" onClick={() => setError('')}><Icon name="close" size={16} /></button></p>}
      <TranscriptionBar transcription={transcription} by={transcribing ? nameOf(transcribing.by) : ''} elapsed={live.elapsed}
        meter={transcription.meter} muted={!room.localParticipant.isMicrophoneEnabled} text={showText} onText={() => setShowText(!showText)} />
      {!room.canPlaybackAudio && <button className="primary" onClick={() => room.startAudio()}>Activar el sonido</button>}
      {!visible && <button className="back" onClick={onShow}><Icon name="bars" /><span>En llamada: {name}</span></button>}
      {visible && state !== ConnectionState.Connected && <p className="status" role="status">{state === ConnectionState.Reconnecting ? 'Reconectando la llamada…' : 'Conectando…'}</p>}
      <div className="floor" hidden={!visible}>
      <div className="floor-main">
      <div className={'view' + (staged ? ' sharing' : '')}>
      {visible && focused && !shown && <div className="stage focused">{tile(focused)}</div>}
      {visible && shown && (
        <div className="stage" ref={stage}>
          <Screen key={screenPub?.trackSid} track={screenPub?.track as RemoteTrack | undefined}>
          <button className="focus" {...named(`Quitar foco de la pantalla de ${shown.name}`)} aria-pressed onClick={() => setFocusKey(null)}><span><Icon name="close" size={16} /></span></button>
          <div className="stage-bar">
            <span>Pantalla de {shown.name}</span>
            <button onClick={() => (document.fullscreenElement ? document.exitFullscreen() : stage.current?.requestFullscreen())} {...named('Pantalla completa')}><Icon name="full" /></button>
          </div>
          </Screen>
        </div>
      )}
      <div className={'grid' + (staged ? ' strip' : '')} ref={grid} hidden={!onPage.length}
        style={{ '--cols': onPage.length, '--tile': tileWidth(onPage.length, area.width, area.height) + 'px' } as CSSProperties}>
        {visible && onPage.map(tile)}
      </div>
      </div>
      {visible && transcribing && <Subtitles lines={live.lines} now={live.now} draft={transcription.draft} userId={user.id} nameOf={nameOf} />}
      </div>
      {visible && transcribing && showText && <LivePanel lines={live.lines} marks={live.marks} draft={transcription.draft} userId={user.id} nameOf={nameOf} onClose={() => setShowText(false)} />}
      </div>
      {visible && <div className="pager">
        <button title="Volumen y opciones de cada persona" data-people={everyone.length} onClick={() => setDialog('people')}>Personas</button>
        {staged && <button onClick={() => setFocusKey(null)}>Ver cuadrícula</button>}
        {pages > 1 && <><button disabled={at === 0} onClick={() => setPage(at - 1)}>Anterior</button><span>{at + 1} de {pages}</span><button disabled={at === pages - 1} onClick={() => setPage(at + 1)}>Siguiente</button></>}
        <label>Cámaras por página <select value={perPage} onChange={(e) => { setPerPage(Number(e.target.value)); setPage(0); localStorage.perPage = e.target.value }}>
          {[4, 9, 16, 25].map((n) => <option key={n}>{n}</option>)}
        </select></label>
      </div>}
      {controls}
      {voice && createPortal(voiceButtons('icon ', 20), voice)}
      {panel && createPortal(
        <section className="call-panel" aria-label="Llamada en curso">
          <div className="room">
            <button className="back" title="Ver la llamada" onClick={onShow}><Icon name="bars" /><span>{name}<small>{state === ConnectionState.Connected ? 'Voz conectada' : state === ConnectionState.Reconnecting ? 'Reconectando…' : 'Conectando…'}</small></span></button>
            <button className="icon hang" {...named('Salir')} onClick={() => onLeave()}><Icon name="hang" /></button>
          </div>
          <div className="controls">{mediaButtons('side', 20)}{moreButtons('side', 20)}</div>
        </section>, panel)}
      {dialog === 'camera' && <CameraDialog room={room} live={me.isCameraEnabled} blurs={blurs} initialBlur={blur} onStart={startCamera} onClose={() => setDialog(null)} />}
      {dialog === 'sound' && <AddSoundDialog onClose={() => { setDialog(null); setBoard(visible ? boardPlace.current : 'side') }} />}
      {dialog === 'devices' && <DevicesDialog room={room} ptt={ptt} onPtt={changePtt} onClose={() => setDialog(null)} />}
      {dialog === 'people' && <PeopleDialog people={everyone} me={me} channelId={channelId} moderate={moderate} rooms={rooms} onClose={() => setDialog(null)} />}
    </div>
  )
}
