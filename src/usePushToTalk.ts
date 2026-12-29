import { Track, createLocalAudioTrack, type AudioCaptureOptions, type Room } from 'livekit-client'
import { useCallback, useEffect, useRef } from 'react'

const typing = (el: EventTarget | null) => el instanceof HTMLElement && !!el.closest('input, textarea, select, [contenteditable]')

/** Publishes the microphone already muted, so joining with push-to-talk sends nothing. */
export async function publishMuted(room: Room, options: AudioCaptureOptions) {
  const track = await createLocalAudioTrack(options)
  await track.mute()
  await room.localParticipant.publishTrack(track, { source: Track.Source.Microphone })
}

/** The microphone is open only while the key (or the button) is held. Works with this tab active. */
export function usePushToTalk(room: Room, enabled: boolean, key: string) {
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const held = useRef(false)
  // In order: a quick press and release must end muted.
  const set = useCallback((on: boolean) => {
    if (held.current === on) return
    held.current = on
    queue.current = queue.current.then(() => room.localParticipant.setMicrophoneEnabled(on)).catch(() => {})
  }, [room])

  useEffect(() => {
    if (!enabled) return
    held.current = true
    set(false)
    const down = (e: KeyboardEvent) => {
      if (e.code !== key || typing(e.target)) return
      e.preventDefault() // Space would also press the focused button.
      e.stopPropagation() // And a letter would change the whiteboard's tool.
      if (!e.repeat) set(true)
    }
    const up = (e: KeyboardEvent) => { if (e.code === key) { if (!typing(e.target)) e.preventDefault(); set(false) } }
    const release = () => set(false)
    addEventListener('keydown', down, true) // Before anything on the page.
    addEventListener('keyup', up, true)
    addEventListener('blur', release)
    return () => { removeEventListener('keydown', down, true); removeEventListener('keyup', up, true); removeEventListener('blur', release) }
  }, [enabled, key, set])
  return set
}
