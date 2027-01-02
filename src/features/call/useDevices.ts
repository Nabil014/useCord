// The microphones, speakers and cameras there are, and which one the call uses.
import type { Room } from 'livekit-client'
import { useEffect, useState } from 'react'
import { messageOf } from '../../lib/api.ts'

export function useDevices(room: Room, onError: (message: string) => void) {
  const [list, setList] = useState<MediaDeviceInfo[]>([])
  const [, redraw] = useState(0)
  const load = () => { navigator.mediaDevices?.enumerateDevices().then(setList, () => {}) }
  useEffect(() => {
    load()
    navigator.mediaDevices?.addEventListener('devicechange', load)
    return () => navigator.mediaDevices?.removeEventListener('devicechange', load)
  }, [])
  const choose = async (kind: MediaDeviceKind, id: string) => {
    try {
      await room.switchActiveDevice(kind, id)
      localStorage[kind] = id
      redraw((n) => n + 1)
    } catch (e) { onError(`No se pudo usar ese dispositivo: ${messageOf(e)}`) }
  }
  return { list, load, choose, active: (kind: MediaDeviceKind): string => localStorage[kind] ?? room.getActiveDevice(kind) ?? '' }
}
export type Devices = ReturnType<typeof useDevices>
