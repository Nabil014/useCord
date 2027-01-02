import { useEffect, useState } from 'react'
import type { Channel, SearchResult } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { time } from '../../lib/dates.ts'
import { excerpt } from '../../lib/text.ts'
import { SearchField } from '../../ui/Field.tsx'
import { Modal } from '../../ui/Modal.tsx'
import { ErrorText, Hint } from '../../ui/Text.tsx'

/** Looks through everything you can see; the server decides what that is. */
export function Search({ channels, onPick, onClose }: { channels: Channel[]; onPick: (m: SearchResult) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<SearchResult[] | null>(null)
  const [error, setError] = useState('')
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
    <Modal title="Buscar mensajes" size="lg" onClose={onClose}
      bar={<SearchField label="Buscar" placeholder="Buscar mensajes y archivos" value={q} autoFocus maxLength={100} onChange={(e) => setQ(e.target.value)} />}>
      <ErrorText>{error}</ErrorText>
      {!results && !error && <Hint>{q.trim().length < 2 ? 'Escribe al menos dos letras.' : 'Buscando…'}</Hint>}
      {results?.length === 0 && <Hint>No hay resultados.</Hint>}
      {!!results?.length && <ul className="-mx-2 grid gap-1 overflow-y-auto px-2">{results.map((m) => (
        <li key={m.id}><button data-slot="button" type="button" className="grid w-full gap-0.5 rounded-lg bg-side px-3.5 py-2.5 text-left hover:bg-raised" onClick={() => onPick(m)}>
          <small>{where(m.channelId)} · {m.author} · {time.format(m.created)}</small>
          <span className="line-clamp-3 wrap-anywhere">{excerpt(m.text, q.trim()) || m.files[0]?.name}</span>
        </button></li>
      ))}</ul>}
    </Modal>
  )
}
