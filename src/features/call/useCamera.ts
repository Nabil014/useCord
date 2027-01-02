// Your camera and the blur behind you.
import { Track, type LocalVideoTrack, type Room } from 'livekit-client'
import { useEffect, useState } from 'react'
import { BLUR, blurProcessor, canBlur } from './blur.ts'
import type { Act } from './useAct.ts'

/** `onPreview` opens the preview: turning the camera on goes through it. */
export function useCamera({ room, act, redraw, onPreview }: { room: Room; act: Act; redraw: () => void; onPreview: () => void }) {
  const me = room.localParticipant
  const trackNow = () => me.getTrackPublication(Track.Source.Camera)?.track as LocalVideoTrack | undefined
  const [blur, setBlur] = useState(() => Number(localStorage.backgroundBlur) || BLUR.none)
  const [blurs, setBlurs] = useState(false)
  useEffect(() => { canBlur().then(setBlurs) }, [])
  const saveBlur = (radius: number) => {
    localStorage.backgroundBlur = radius
    setBlur(radius)
  }
  // Turning it off drops the track, so the next one starts clean.
  const toggle = () => {
    if (!me.isCameraEnabled) return onPreview()
    act(async () => me.unpublishTrack(trackNow()!), 'la cámara')
  }
  const start = async (track: LocalVideoTrack, radius: number) => {
    const old = trackNow()
    if (old) await me.unpublishTrack(old)
    await me.publishTrack(track)
    saveBlur(radius)
    redraw()
  }
  // From the menu, on the camera that is already on; off, it is only remembered for the next time.
  const toggleBlur = () => act(async () => {
    const next = blur ? BLUR.none : BLUR.strong
    const track = trackNow()
    if (track) {
      if (next) await track.setProcessor(await blurProcessor(next))
      else await track.stopProcessor()
    }
    saveBlur(next)
  }, 'el desenfoque')
  return { on: me.isCameraEnabled, toggle, start, blur, blurs, toggleBlur, preview: onPreview }
}
export type Camera = ReturnType<typeof useCamera>
