// The transcript of the call you are in: whether there is one, whether you agreed, and your own words going to it.
import { useEffect, useRef, useState } from 'react'
import type { Transcribing } from '../../../shared/transcription.ts'
import { api, messageOf } from '../../lib/api.ts'
import { loadEngine, type Engine } from './engine.ts'
import { listen } from './mic.ts'
import type { Context } from './words.ts'

/** Phones don't write theirs: the model is heavy for them. They still see that it is happening. */
const onPhone = () => matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 700

interface Options {
  channelId: string
  userId: string
  /** The one being taken in this room, if any. */
  active: Transcribing | undefined
  /** Your microphone while it is open. */
  track: MediaStreamTrack | undefined
  context: Context
  onError: (message: string) => void
  /** You asked to end it. */
  onStop: () => void
}

export function useTranscription({ channelId, userId, active, track, context, onError, onStop }: Options) {
  const [available, setAvailable] = useState(false)
  const [phone] = useState(onPhone)
  /** Your answer, for one transcript: the next one asks again. */
  const [answer, setAnswer] = useState<{ id: string; yes: boolean } | null>(null)
  const [engine, setEngine] = useState<Engine | null>(null)
  const [draft, setDraft] = useState('')
  /** The drawing of your voice, moved directly: drawing the call again for each sound would be too much. */
  const meter = useRef<HTMLSpanElement>(null)
  const now = useRef(context)
  now.current = context

  useEffect(() => { api<{ available: boolean }>('/transcription').then((r) => setAvailable(r.available), () => {}) }, [])

  const id = active?.id
  const accepted = answer && answer.id === id ? answer.yes : null
  const writing = !!id && accepted === true && !phone

  useEffect(() => {
    if (!writing) return
    let stopped = false, made: Engine | null = null, failed = false
    const send = (text: string, ago: number) => {
      api(`/voice/${channelId}/transcript/${id}/lines`, { method: 'POST', body: { text, ago } }).catch((e) => {
        if (stopped || failed) return // It is over: the last words can be late.
        failed = true
        onError(`No se pudo guardar la transcripción: ${messageOf(e)}`)
      })
    }
    loadEngine(now.current, { onSentence: send, onDraft: (text) => { if (!stopped) setDraft(text) }, onError }).then((loaded) => {
      if (stopped) return loaded.close()
      made = loaded
      setEngine(loaded)
    }, (e) => {
      if (stopped) return
      setAnswer({ id, yes: false })
      onError(messageOf(e))
    })
    return () => {
      stopped = true
      made?.close()
      setEngine(null)
      setDraft('')
    }
  }, [writing, id, channelId])

  // Nothing is heard while your microphone is closed.
  useEffect(() => {
    if (!engine || !track) return
    const hear = (pcm: Float32Array) => {
      let sum = 0
      for (const sample of pcm) sum += sample * sample
      meter.current?.style.setProperty('--level', String(Math.min(1, Math.sqrt(sum / pcm.length) * 8)))
      engine.hear(pcm)
    }
    const stop = listen(track, hear, (e) => onError(`No se pudo oír el micrófono: ${messageOf(e)}`))
    return () => { stop(); engine.pause() }
  }, [engine, track])

  return {
    /** Whether the button to start is offered. */
    canStart: available && !phone && !active,
    active, phone, accepted,
    mine: active?.by === userId,
    loading: writing && !engine,
    draft, meter,
    mark: () => api(`/voice/${channelId}/transcript/${id}/marks`, { method: 'POST' }).catch((e) => onError(messageOf(e))),
    start: () => api<Transcribing>(`/voice/${channelId}/transcript`, { method: 'POST' })
      // Whoever asks for it agrees to it.
      .then((t) => { if (t.by === userId) setAnswer({ id: t.id, yes: true }) }, (e) => onError(messageOf(e))),
    stop: () => api(`/voice/${channelId}/transcript`, { method: 'DELETE' }).then(onStop, (e) => onError(messageOf(e))),
    reply: (yes: boolean) => { if (id) setAnswer({ id, yes }) },
  }
}
export type Transcription = ReturnType<typeof useTranscription>
