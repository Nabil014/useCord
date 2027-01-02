// Sharing your screen, and how it is sent.
import { VideoPreset, type Room } from 'livekit-client'
import { useState } from 'react'
import { api } from '../../lib/api.ts'
import { isPreset, M, SCREEN, screenAllowed, type Preset } from './screenQuality.ts'
import type { Act } from './useAct.ts'

export function useScreenShare({ room, channelId, act }: { room: Room; channelId: string; act: Act }) {
  const me = room.localParticipant, sharing = me.isScreenShareEnabled
  const [preset, setPreset] = useState<Preset>(() => (isPreset(localStorage.screen ?? '') ? localStorage.screen as Preset : 'game'))
  const choose = (id: Preset) => {
    setPreset(id)
    localStorage.screen = id
  }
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
  return { sharing, preset, choose, toggle: () => { act(share, 'la pantalla') } }
}
export type ScreenShare = ReturnType<typeof useScreenShare>
