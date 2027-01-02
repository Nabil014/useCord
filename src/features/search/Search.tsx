import { useEffect, useRef, useState } from 'react'
import type { Channel, SearchResult } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { time } from '../../lib/dates.ts'
import { excerpt } from '../../lib/text.ts'

/** Looks through everything you can see; the server decides what that is. */
export function Search({ channels, onPick, onClose }: { channels: Channel[]; onPick: (m: SearchResult) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [q, setQ] = useState('')
  const [results, setResults] = useState<SearchResult[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { ref.current!.showModal() }, [])
  useEffect(() => {
    setResults(null)
    setError('')
    if (q.trim().length < 2) return
    let old = false
    const timer = setTimeout(() => {
      api<SearchResult[]>('/search?q=' + encodeURIComponent(q.trim())).then((r) => !old && setResults(r), (e) => !old && setError(messageOf(e)))
    }, 250)
    return () => { old = true; clearTimeout(timer) }
  }, [q])
  const where = (id: string) => { const c = channels.find((c) => c.id === id); return c ? (c.direct ? c.name : '#' + c.name) : '' }
  return (
    <dialog ref={ref} className="search" onClose={onClose} aria-label="Buscar mensajes">
      <div className="row">
        <input type="search" value={q} autoFocus maxLength={100} placeholder="Buscar mensajes y archivos" aria-label="Buscar" onChange={(e) => setQ(e.target.value)} />
        <button onClick={onClose}>Cerrar</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {results?.length === 0 && <p className="hint">No hay resultados.</p>}
      <ul>{results?.map((m) => (
        <li key={m.id}><button onClick={() => onPick(m)}>
          <small>{where(m.channelId)} · {m.author} · {time.format(m.created)}</small>
          <span>{excerpt(m.text, q.trim()) || m.files[0]?.name}</span>
        </button></li>
      ))}</ul>
    </dialog>
  )
}
