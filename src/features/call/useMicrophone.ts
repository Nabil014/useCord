// Your microphone and your sound: muted, deafened, or open only while you hold a key.
import type { Room } from 'livekit-client'
import { useRef, useState } from 'react'
import type { Act } from './useAct.ts'
import { usePushToTalk } from './usePushToTalk.ts'

export interface PushToTalk { enabled: boolean; key: string }
export const savedPtt = (): PushToTalk => ({ enabled: localStorage.ptt === '1', key: localStorage.pttKey || 'Space' })
export const keyName = (code: string) => code === 'Space' ? 'Espacio' : code.replace(/^(Key|Digit)/, '')

export function useMicrophone({ room, entry, joined, tried, act }: {
  room: Room; entry: { muted: boolean; deaf: boolean }; joined: boolean; tried: boolean; act: Act
}) {
  const me = room.localParticipant
  const [ptt, setPtt] = useState(savedPtt)
  const [deaf, setDeaf] = useState(entry.deaf)
  const micBefore = useRef(!entry.muted)
  const talk = usePushToTalk(room, ptt.enabled && joined && !deaf, ptt.key)
  const changePtt = (next: PushToTalk) => {
    localStorage.ptt = next.enabled ? '1' : '0'
    localStorage.pttKey = next.key
    setPtt(next)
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
  const toggle = () => act(async () => {
    setDeaf(false) // Speaking again means listening again.
    await me.setMicrophoneEnabled(!me.isMicrophoneEnabled)
  }, 'el micrófono')
  // With push to talk the microphone is closed most of the time: that isn't being muted.
  const muted = deaf || (!ptt.enabled && (tried ? !me.isMicrophoneEnabled : entry.muted))
  // Until `ready` it is still opening: a click would undo it.
  return { ready: tried, open: me.isMicrophoneEnabled, muted, deaf, toggle, toggleDeaf, ptt, changePtt, talk }
}
export type Microphone = ReturnType<typeof useMicrophone>
