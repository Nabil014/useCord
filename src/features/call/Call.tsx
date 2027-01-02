// The call: who and what is on screen, what is downloaded, and its controls here and in the sidebar.
import { ConnectionState, Track, type Participant, type RemoteTrack } from 'livekit-client'
import { useContext, useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { TEMPLATES, type Channel, type TemplateId, type Tool, type User } from '../../../shared/schema.ts'
import type { Transcribing } from '../../../shared/transcription.ts'
import { api, messageOf } from '../../lib/api.ts'
import type { Live, Subscribe } from '../../lib/events.ts'
import { ShowProfile } from '../../lib/people.ts'
import { useDismiss } from '../../lib/useDismiss.ts'
import { Button, IconButton } from '../../ui/Button.tsx'
import { cn } from '../../ui/cn.ts'
import { Icon, type IconName } from '../../ui/Icon.tsx'
import { Menu, MenuItem, MenuSeparator } from '../../ui/Menu.tsx'
import { named } from '../../ui/named.ts'
import { Notice } from '../../ui/Notice.tsx'
import { CheerPicker, DecisionDialog, FloatingCheers, MeetingBar, TemplateDialog, TimerDialog, ToolPanel, useRoomWork, useTools } from '../meeting/index.ts'
import { LivePanel, Subtitles, TranscriptionBar, useLive, useTranscription } from '../transcription/index.ts'
import { DevicesDialog, PeopleDialog } from './CallDialogs.tsx'
import { tileWidth } from './callLayout.ts'
import { CameraDialog } from './CameraDialog.tsx'
import { CallButton, MediaButtons, VoiceButtons } from './Controls.tsx'
import { Media, Screen } from './Media.tsx'
import { AddSoundDialog, Soundboard } from './soundboard/Soundboard.tsx'
import { useSoundboard } from './soundboard/useSoundboard.ts'
import { corner, cover, ScreenTile, Tile } from './Tiles.tsx'
import { useAct } from './useAct.ts'
import { useCamera } from './useCamera.ts'
import { useMicrophone } from './useMicrophone.ts'
import { useRoom } from './useRoom.ts'
import { useScreenShare } from './useScreenShare.ts'
import { applyVolume, isOff, setOff } from './volumes.ts'

const { Camera, Microphone, ScreenShare, ScreenShareAudio } = Track.Source

/** Back to the call, from wherever you are. */
const back = 'flex min-w-0 flex-1 items-center gap-2.5 rounded-md pl-0.5 text-left text-sm font-semibold text-live'

interface CallProps {
  /** Places in the sidebar for the call's panel, and for the microphone and sound beside your name. */
  panel: HTMLElement | null; voice: HTMLElement | null
  channelId: string; name: string; visible: boolean; onShow: () => void; onLeave: (message?: string) => void
  user: User; subscribe: Subscribe
  /** Who is talking, muted or sharing, for the channel list. */
  onPeople: (people: Record<string, Live>) => void
  /** Your own microphone, sound and camera, for those outside the room. */
  entry: { muted: boolean; deaf: boolean }
  /** When it changes, your microphone is turned on. */
  speak: number
  /** You were let in: you can talk, and little more. */
  guest: boolean
  /** A private call has no meeting: no notes, templates or anything else of a room. */
  direct: boolean
  /** What to do as soon as you are in. */
  begin: { template: TemplateId | null } | null
  onBegun: () => void
  /** Opens the room's whiteboard, over the call. */
  onBoard: () => void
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

export function Call({ panel, voice, channelId, name, visible, onShow, onLeave, user, subscribe, onPeople, entry, speak, guest, direct, begin, onBegun, onBoard, onMedia, deafened, moderate, rooms, onMessage, transcribing, nameOf, onTranscriptEnd }: CallProps) {
  const showProfile = useContext(ShowProfile)
  const [error, setError] = useState('')
  const [dialog, setDialog] = useState<'devices' | 'people' | 'camera' | 'sound' | 'template' | 'timer' | 'decision' | null>(null)
  const [page, setPage] = useState(0)
  const [perPage, setPerPage] = useState(() => Number(localStorage.perPage) || (innerWidth < 700 ? 4 : 16))
  const firstPage = useRef(perPage)
  const { room, everyone, joined, tried, redraw } = useRoom({ channelId, entry, firstPage, onError: setError, onLeave })
  const me = room.localParticipant
  const { busy, act } = useAct(setError, redraw)
  const mic = useMicrophone({ room, entry, joined, tried, act })
  const spoken = useRef(speak)
  useEffect(() => { if (spoken.current !== speak && !mic.open) { spoken.current = speak; mic.toggle() } }, [speak])
  const camera = useCamera({ room, act, redraw, onPreview: () => setDialog('camera') })
  const screen = useScreenShare({ room, channelId, act })
  const played = useSoundboard({ channelId, userId: user.id, deaf: mic.deaf, subscribe })

  /** The key of the tile in the big space; without one, everything is in the grid. */
  const [focusKey, setFocusKey] = useState<string | null>(null)
  const lastScreen = useRef('')
  const [area, setArea] = useState({ width: 1, height: 1 })
  const grid = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null)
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
  useEffect(() => { for (const p of room.remoteParticipants.values()) applyVolume(p) })

  useEffect(() => {
    if (!grid.current) return
    // Hidden it measures nothing: keep the last size, so the tiles don't come back tiny.
    const watch = new ResizeObserver(([e]) => e?.contentRect.width && setArea({ width: e.contentRect.width, height: e.contentRect.height }))
    watch.observe(grid.current)
    return () => watch.disconnect()
  }, [])

  // What the rest of the app shows of the call. Someone whose sound is playing is marked as if they were talking.
  const people = JSON.stringify(Object.fromEntries(everyone.filter((p) => p.identity).map((p): [string, Live] => [p.identity,
    { muted: !p.isMicrophoneEnabled, camera: p.isCameraEnabled, speaking: p.isSpeaking || p.identity in played, sharing: !!p.getTrackPublication(ScreenShare) }])))
  useEffect(() => onPeople(JSON.parse(people)), [people])
  const { muted, deaf } = mic, cameraOn = camera.on
  useEffect(() => onMedia({ muted, deaf, camera: cameraOn }), [muted, deaf, cameraOn])

  const transcription = useTranscription({
    channelId, userId: user.id, active: transcribing, onError: setError, onStop: onTranscriptEnd,
    track: mic.open ? me.getTrackPublication(Microphone)?.track?.mediaStreamTrack : undefined,
    context: { chat: name, people: everyone.flatMap((p) => (p.name ? [p.name] : [])) },
  })
  const live = useLive(channelId, transcribing?.id, subscribe)
  /** The panel with the text: open where there is room for it beside the call. */
  const [showText, setShowText] = useState(() => innerWidth > 1180)

  const isRoom = !direct && !guest
  const work = useRoomWork(channelId, subscribe, isRoom), tools = useTools(work?.live)
  const template = work?.live?.template
  const report = (sent: Promise<unknown>) => { sent.then(() => {}, (e) => setError(messageOf(e))) }
  /** Writing it down was asked for before it was known whether it can be. */
  const [record, setRecord] = useState(false)
  const begun = async (id: TemplateId | null) => {
    if (id) {
      try { await api(`/voice/${channelId}/meeting`, { method: 'POST', body: { template: id } }) } catch (e) { return setError(messageOf(e)) }
      if ((TEMPLATES[id].tools as Tool[])[0] === 'board') onBoard() // Only for who starts it: the others see where it is.
    }
    setRecord(true)
  }
  useEffect(() => { if (joined && begin) { onBegun(); void begun(begin.template) } }, [joined, begin])
  const canRecord = transcription.canStart && !guest && room.state === ConnectionState.Connected
  useEffect(() => { if (record && canRecord) { setRecord(false); transcription.start() } }, [record, canRecord])
  const endMeeting = () => { if (confirm('¿Terminar la reunión para todos? Cada uno sale de la sala y queda guardado lo que se anotó.')) report(api(`/voice/${channelId}/meeting`, { method: 'DELETE' })) }

  const toggleOff = (what: 'silenced' | 'novideo', id: string) => {
    setOff(what, id, !isOff(what, id))
    redraw() // The effects above apply it.
  }
  const action = (icon: IconName, label: string, onClick: () => void, pressed?: boolean) =>
    <button data-slot="button" type="button" className="grid size-7.5 place-items-center rounded-md bg-rail text-ink hover:bg-high aria-pressed:text-bad" {...named(label)} aria-pressed={pressed} onClick={onClick}><Icon name={icon} size={16} /></button>
  /** What you can do with someone, over their tile. */
  const personActions = (p: Participant) => {
    const id = p.identity, name = p.name || id
    const silenced = isOff('silenced', id), noVideo = isOff('novideo', id)
    return (
      <div className="person-actions absolute top-2 left-2 z-2 flex gap-1" role="group" aria-label={`Acciones para ${name}`}>
        {action(silenced ? 'voiceOff' : 'voice', silenced ? `Volver a oír a ${name}` : `Dejar de oír a ${name}`, () => toggleOff('silenced', id), silenced)}
        {(noVideo || p.isCameraEnabled) && action(noVideo ? 'camOff' : 'cam', noVideo ? `Mostrar el video de ${name}` : `Ocultar el video de ${name}`, () => toggleOff('novideo', id), noVideo)}
        {action('chat', `Enviar mensaje a ${name}`, () => onMessage(id))}
        {action('user', `Ver perfil de ${name}`, () => showProfile(id))}
      </div>
    )
  }

  const state = room.state
  const tile = ({ p, screen, key }: typeof items[number]) => screen
    ? <ScreenTile key={key} participant={p} live={!staged} paused={paused[p.getTrackPublication(ScreenShare)!.trackSid]}
      onPause={(frame) => setPaused((all) => ({ ...all, [p.getTrackPublication(ScreenShare)!.trackSid]: frame }))} onFocus={() => setFocusKey(key)} />
    : <Tile key={key} participant={p} local={p === me} deaf={p === me ? mic.deaf : deafened.includes(p.identity)}
    played={played[p.identity]?.emoji}
    focused={key === focusKey} onFocus={() => setFocusKey(key === focusKey ? null : key)}
    silenced={p !== me && isOff('silenced', p.identity)} noVideo={p !== me && isOff('novideo', p.identity)} actions={p !== me && personActions(p)} />
  const audio = [...room.remoteParticipants.values()].flatMap((p) => [...p.trackPublications.values()]).filter((t) => t.kind === 'audio' && t.track)
  /** Which of the two buttons opened the soundboard: the call's or the sidebar's. */
  const [board, setBoard] = useState<'call' | 'side' | null>(null)
  const boardPlace = useRef<'call' | 'side'>('call')
  const boardBox = useDismiss<HTMLSpanElement>(!!board, () => setBoard(null))
  const moreButtons = (place: 'call' | 'side') => <>
    <span className={place === 'side' ? 'flex min-w-0' : undefined} ref={board === place ? boardBox : undefined}>
      <CallButton place={place} icon="board" label="Sonidos" tone={board === place ? 'on' : undefined} aria-expanded={board === place} onClick={() => setBoard(board === place ? null : place)} />
      {board === place && <Soundboard side={place === 'side'} channelId={channelId} me={user.id} admin={!!user.admin} deaf={deaf} subscribe={subscribe} onAdd={() => { boardPlace.current = place; setBoard(null); setDialog('sound') }} />}
    </span>
    <CallButton place={place} icon="settings" label="Dispositivos" onClick={() => setDialog('devices')} />
  </>

  return (
    <div className={cn('call flex flex-col', visible ? 'min-h-0 flex-1 gap-2.5 bg-stage px-4 pt-3.5 pb-4 max-md:px-2.5 max-md:pt-2.5 max-md:pb-3'
      // On a phone the sidebar is hidden, so a bar over the conversation keeps the essentials.
      : 'docked shrink-0 bg-side max-md:flex-row max-md:flex-wrap max-md:items-center max-md:gap-1.5 max-md:px-2.5 max-md:py-1.5')}>
      {!mic.deaf && audio.map((t) => <Media key={t.trackSid} track={t.track as RemoteTrack} />)}
      {error && <Notice className={visible ? undefined : 'basis-full md:m-2'} onClose={() => setError('')}>{error}</Notice>}
      <TranscriptionBar transcription={transcription} by={transcribing ? nameOf(transcribing.by) : ''} elapsed={live.elapsed}
        meter={transcription.meter} muted={!mic.open} text={showText && !tools.tool} onText={() => { setShowText(!!tools.tool || !showText); tools.hide() }} />
      {visible && isRoom && <MeetingBar channelId={channelId} live={work?.live ?? null} tools={tools} drawing={!!template && (TEMPLATES[template].tools as Tool[]).includes('board')} onBoard={onBoard} onError={report} />}
      {!room.canPlaybackAudio && <Button look="primary" className={visible ? undefined : 'md:m-2'} onClick={() => room.startAudio()}>Activar el sonido</Button>}
      {!visible && <button data-slot="button" type="button" className={cn(back, 'min-h-11 md:hidden')} onClick={onShow}><Icon name="bars" /><span className="truncate">En llamada: {name}</span></button>}
      {visible && state !== ConnectionState.Connected && <p className="text-sm font-semibold text-live" role="status">{state === ConnectionState.Reconnecting ? 'Reconectando la llamada…' : 'Conectando…'}</p>}
      <div className="@container relative flex min-h-0 flex-1 gap-3" hidden={!visible}>
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-3">
      {visible && focused && !shown && <div className="stage focused">{tile(focused)}</div>}
      {visible && shown && (
        <div className="stage" ref={stage}>
          <Screen key={screenPub?.trackSid} track={screenPub?.track as RemoteTrack | undefined}>
          <button data-slot="button" type="button" className={cn(cover, 'justify-start')} {...named(`Quitar foco de la pantalla de ${shown.name}`)} aria-pressed onClick={() => setFocusKey(null)}><span className={corner}><Icon name="close" size={16} /></span></button>
          <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 z-2 flex items-center justify-between gap-2.5">
            <span className="truncate rounded-md bg-rail px-3 py-1.5 text-sm font-semibold text-ink">Pantalla de {shown.name}</span>
            <IconButton icon="full" label="Pantalla completa" className="pointer-events-auto size-10 bg-rail text-ink hover:bg-high" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : stage.current?.requestFullscreen())} />
          </div>
          </Screen>
        </div>
      )}
      <div className={'tiles' + (staged ? ' strip' : '')} ref={grid} hidden={!onPage.length}
        style={{ '--cols': onPage.length, '--tile': tileWidth(onPage.length, area.width, area.height) + 'px' } as CSSProperties}>
        {visible && onPage.map(tile)}
      </div>
      </div>
      {visible && transcribing && <Subtitles lines={live.lines} now={live.now} draft={transcription.draft} userId={user.id} nameOf={nameOf} />}
      {visible && <FloatingCheers channelId={channelId} subscribe={subscribe} nameOf={nameOf} />}
      </div>
      {visible && work && <ToolPanel channelId={channelId} work={work} tools={tools} me={user.id} manage={moderate} nameOf={nameOf} />}
      {visible && transcribing && showText && !tools.tool && <LivePanel lines={live.lines} marks={live.marks} draft={transcription.draft} userId={user.id} nameOf={nameOf} onClose={() => setShowText(false)} />}
      </div>
      {visible && <div className="pager flex flex-wrap items-center justify-center gap-3 text-sm text-dim">
        <Button size="sm" title="Volumen y opciones de cada persona" data-people={everyone.length} onClick={() => setDialog('people')}><Icon name="users" size={16} />Personas</Button>
        {staged && <Button size="sm" onClick={() => setFocusKey(null)}>Ver cuadrícula</Button>}
        {pages > 1 && <><Button size="sm" disabled={at === 0} onClick={() => setPage(at - 1)}>Anterior</Button><span>{at + 1} de {pages}</span><Button size="sm" disabled={at === pages - 1} onClick={() => setPage(at + 1)}>Siguiente</Button></>}
        <label className="flex items-center gap-2">Cámaras por página <select data-slot="input" className="h-9 rounded-md bg-raised px-2 text-ink pointer-coarse:h-11" value={perPage} onChange={(e) => { setPerPage(Number(e.target.value)); setPage(0); localStorage.perPage = e.target.value }}>
          {[4, 9, 16, 25].map((n) => <option key={n}>{n}</option>)}
        </select></label>
      </div>}
      <div className={cn('controls relative flex items-center justify-center', visible ? 'flex-wrap gap-2 max-md:gap-1.5' : 'gap-1.5 md:hidden')}>
        <VoiceButtons place={visible ? 'call' : 'bar'} mic={mic} busy={busy} />
        {visible && <>
          <MediaButtons place="call" camera={camera} screen={screen} busy={busy} />
          {moreButtons('call')}
          <CheerPicker channelId={channelId} onError={report} button={(open, toggle) => <CallButton place="call" icon="smile" label="Reaccionar" tone={open ? 'on' : undefined} aria-expanded={open} onClick={toggle} />} />
          {isRoom ? <Menu align="end" trigger={<CallButton place="call" icon="tools" label="Herramientas" />}>
            <MenuItem icon="notes" onClick={() => tools.open('notes')}>Notas</MenuItem>
            <MenuItem icon="cards" onClick={() => tools.open('cards')}>Tablero</MenuItem>
            <MenuItem icon="poll" onClick={() => tools.open('poll')}>Votación</MenuItem>
            <MenuItem icon="draw" onClick={onBoard}>Pizarra</MenuItem>
            <MenuItem icon="clock" onClick={() => setDialog('timer')}>Temporizador</MenuItem>
            <MenuItem icon="decided" onClick={() => setDialog('decision')}>Anotar decisión</MenuItem>
            <MenuSeparator />
            <MenuItem icon="template" onClick={() => setDialog('template')}>{template ? 'Cambiar de plantilla' : 'Usar una plantilla'}</MenuItem>
            {canRecord && <MenuItem icon="transcript" onClick={transcription.start}>Transcribir</MenuItem>}
            {moderate && <><MenuSeparator /><MenuItem icon="hang" onClick={endMeeting}>Terminar reunión</MenuItem></>}
          </Menu> : canRecord && <CallButton place="call" icon="transcript" label="Transcribir" title="Pasar a texto lo que se hable" onClick={transcription.start} />}
        </>}
        <CallButton place={visible ? 'call' : 'bar'} icon="hang" tone="danger" label="Salir" className={visible ? 'w-17 max-md:w-13' : undefined} onClick={() => onLeave()} />
      </div>
      {voice && createPortal(<VoiceButtons place="you" mic={mic} busy={busy} />, voice)}
      {panel && createPortal(
        <section className="mx-2 mt-2 grid gap-2 rounded-lg bg-raised p-2" aria-label="Llamada en curso">
          <div className="flex min-w-0 items-center gap-1">
            <button data-slot="button" type="button" className={back} title="Ver la llamada" onClick={onShow}><Icon name="bars" /><span className="min-w-0 truncate">{name}<small className="block">{state === ConnectionState.Connected ? 'Voz conectada' : state === ConnectionState.Reconnecting ? 'Reconectando…' : 'Conectando…'}</small></span></button>
            <IconButton icon="hang" label="Salir" className="text-bad hover:bg-red/25 hover:text-bad" onClick={() => onLeave()} />
          </div>
          <div className="relative grid grid-cols-2 gap-1"><MediaButtons place="side" camera={camera} screen={screen} busy={busy} />{moreButtons('side')}</div>
        </section>, panel)}
      {dialog === 'camera' && <CameraDialog room={room} live={camera.on} blurs={camera.blurs} initialBlur={camera.blur} onStart={camera.start} onClose={() => setDialog(null)} />}
      {dialog === 'sound' && <AddSoundDialog onClose={() => { setDialog(null); setBoard(visible ? boardPlace.current : 'side') }} />}
      {dialog === 'template' && <TemplateDialog onPick={(id) => void begun(id)} onClose={() => setDialog(null)} />}
      {dialog === 'timer' && <TimerDialog onPick={(minutes) => report(api(`/voice/${channelId}/timer`, { method: 'PUT', body: { minutes } }))} onClose={() => setDialog(null)} />}
      {dialog === 'decision' && <DecisionDialog path={`/voice/${channelId}/decisions`} onClose={() => setDialog(null)} />}
      {dialog === 'devices' && <DevicesDialog room={room} ptt={mic.ptt} onPtt={mic.changePtt} onClose={() => setDialog(null)} />}
      {dialog === 'people' && <PeopleDialog people={everyone} me={me} channelId={channelId} moderate={moderate} rooms={rooms} onClose={() => setDialog(null)} />}
    </div>
  )
}
