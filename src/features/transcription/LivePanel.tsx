// Everything said so far, beside the call, to catch up on what you missed.
import { useLayoutEffect, useRef } from 'react'
import type { Mark } from '../../../shared/transcription.ts'
import { personStyle } from '../../lib/people.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { clock, type Line } from './useLive.ts'

export function LivePanel({ lines, marks, draft, userId, nameOf, onClose }: { lines: Line[]; marks: Mark[]; draft: string; userId: string; nameOf: (id: string) => string; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const atEnd = useRef(true)
  useLayoutEffect(() => { if (atEnd.current) box.current!.scrollTop = box.current!.scrollHeight }, [lines, marks, draft])
  // A mark belongs to the last sentence said before it, as in the finished transcript.
  const marked = new Set(marks.map((m) => Math.max(0, lines.findLastIndex((l) => l.at <= m.at))))
  return (
    <section className="live-panel" aria-label="Texto en vivo">
      <header><h3>En vivo</h3><button onClick={onClose}>Ocultar</button></header>
      <div className="live-lines" role="log" tabIndex={0} ref={box}
        onScroll={(e) => { const el = e.currentTarget; atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40 }}>
        {!lines.length && !draft && <p className="hint">Aquí aparece lo que se diga.</p>}
        {lines.map((l, i) => (
          <div key={`${l.userId}-${l.at}`} className={'said' + (marked.has(i) ? ' marked' : '')} style={personStyle(l.userId)}>
            <Avatar id={l.userId} name={nameOf(l.userId)} />
            <p><b>{nameOf(l.userId)}</b> <time>{clock(l.at)}</time>{marked.has(i) && <span className="star" role="img" aria-label="Momento marcado"> ★</span>}<br />{l.text}</p>
          </div>
        ))}
        {draft && <div className="said draft" style={personStyle(userId)} aria-hidden="true"><Avatar id={userId} name={nameOf(userId)} /><p><b>{nameOf(userId)}</b><br />{draft}…</p></div>}
      </div>
    </section>
  )
}
