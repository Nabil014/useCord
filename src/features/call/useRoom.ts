// Your connection to the room: who is there and in what order, and the sounds of what happens while you are inside.
import { ConnectionState, DisconnectReason, Room, RoomEvent, Track, VideoPresets, type Participant } from 'livekit-client'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { api, messageOf } from '../../lib/api.ts'
import { play } from '../../lib/sounds.ts'
import { keepOrder, promote } from './callLayout.ts'
import { savedPtt } from './useMicrophone.ts'
import { publishMuted } from './usePushToTalk.ts'

const { Microphone, ScreenShare } = Track.Source

const REASONS: Partial<Record<DisconnectReason, string>> = {
  [DisconnectReason.DUPLICATE_IDENTITY]: 'Entraste a esta sala desde otra ventana.',
  [DisconnectReason.PARTICIPANT_REMOVED]: 'Te han sacado de la sala.',
  [DisconnectReason.ROOM_DELETED]: 'La sala se ha borrado.',
}

const saved = (kind: MediaDeviceKind): string | undefined => localStorage[kind] || undefined

/** `firstPage` is how many people fit on the first page: whoever talks comes to it. */
export function useRoom({ channelId, entry, firstPage, onError, onLeave }: {
  channelId: string; entry: { muted: boolean; deaf: boolean }; firstPage: RefObject<number>
  onError: (message: string) => void; onLeave: (message?: string) => void
}) {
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
  const [joined, setJoined] = useState(false)
  /** The microphone was opened, or couldn't be: from here on, off means muted. */
  const [tried, setTried] = useState(false)
  const lastSpoke = useRef<Record<string, number>>({})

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
        if (!stopped) onError(e instanceof Error && e.name === 'NotAllowedError' ? 'Sin permiso para el micrófono: puedes escuchar, pero no hablar.' : `No se pudo usar el micrófono: ${messageOf(e)}`)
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
  return { room, everyone, joined, tried, redraw: () => refresh((n) => n + 1) }
}
