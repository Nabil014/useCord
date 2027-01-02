// What is being said and marked in the transcript of your call, as it happens.
import { useEffect, useState } from 'react'
import type { LiveLine, LiveTranscript, Mark } from '../../../shared/transcription.ts'
import { api } from '../../lib/api.ts'
import type { Subscribe } from '../../lib/events.ts'

/** `heard` is when it reached this browser: subtitles leave a while after that. Earlier lines have 0. */
export type Line = LiveLine & { heard: number }

interface Live { id: string; started: number; lines: Line[]; marks: Mark[] }

const same = (a: LiveLine, b: LiveLine) => a.userId === b.userId && a.at === b.at && a.text === b.text

export function useLive(channelId: string, id: string | undefined, subscribe: Subscribe) {
  const [live, setLive] = useState<Live | null>(null)
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    if (!id) return
    let gone = false
    setLive({ id, started: Date.now(), lines: [], marks: [] })
    const change = (work: (old: Live) => Live) => setLive((old) => (old?.id === id ? work(old) : old))
    const off = subscribe((e) => {
      if (e.t === 'transcript-line' && e.transcript === id) change((o) => ({ ...o, lines: [...o.lines.filter((l) => !same(l, e.line)), { ...e.line, heard: Date.now() }].sort((a, b) => a.at - b.at) }))
      if (e.t === 'transcript-mark' && e.transcript === id) change((o) => ({ ...o, marks: [...o.marks, e.mark] }))
    })
    // What was said before you arrived. It may fail while you are still joining: then you follow from now.
    api<LiveTranscript>(`/voice/${channelId}/transcript/${id}`).then((r) => {
      if (gone) return
      change((o) => ({
        ...o, started: Date.now() - r.elapsed,
        lines: [...r.lines.filter((l) => !o.lines.some((x) => same(x, l))).map((l) => ({ ...l, heard: 0 })), ...o.lines].sort((a, b) => a.at - b.at),
        marks: [...r.marks.filter((m) => !o.marks.some((x) => x.userId === m.userId && x.at === m.at)), ...o.marks],
      }))
    }, () => {})
    const tick = setInterval(() => setNow(Date.now()), 1000)
    return () => { gone = true; off(); clearInterval(tick); setLive(null) }
  }, [channelId, id])

  const current = live && live.id === id ? live : null
  return { lines: current?.lines ?? [], marks: current?.marks ?? [], elapsed: current ? Math.max(0, now - current.started) : 0, now }
}

/** 00:42, as in the finished transcript. */
export function clock(ms: number) {
  const s = Math.floor(ms / 1000)
  const two = (n: number) => String(n).padStart(2, '0')
  return (s >= 3600 ? `${Math.floor(s / 3600)}:` : '') + `${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`
}
