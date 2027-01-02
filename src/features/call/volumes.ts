// How loud you hear each person. Only you: it is kept in this browser.
import { Track, type RemoteParticipant } from 'livekit-client'

export const volumeOf = (id: string) => Number(localStorage['volume:' + id] ?? 100)
/** What you turned off for yourself about someone. The others still hear and see them. */
export const isOff = (what: 'silenced' | 'novideo', id: string) => localStorage[`${what}:${id}`] === '1'
export const setOff = (what: 'silenced' | 'novideo', id: string, off: boolean) => {
  if (off) localStorage[`${what}:${id}`] = '1'
  else localStorage.removeItem(`${what}:${id}`)
}
/** Applies the volume you chose for someone, to their voice and the sound of their screen. */
export function applyVolume(p: RemoteParticipant) {
  const volume = isOff('silenced', p.identity) ? 0 : volumeOf(p.identity) / 100
  p.setVolume(volume, Track.Source.Microphone)
  p.setVolume(volume, Track.Source.ScreenShareAudio)
}
