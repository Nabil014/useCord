// A finished transcript in the chat: how it starts, its summary, and the whole text to read here or take as a file.
import { useCallback, useEffect, useState } from 'react'
import type { Attached } from '../../../shared/schema.ts'
import type { SavedSummary, Summary } from '../../../shared/transcription.ts'
import { api, messageOf } from '../../lib/api.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { onSummary, summarize, summarizing, support } from './summary.ts'

const PARTS = [['decisiones', 'Decisiones'], ['tareas', 'Tareas'], ['pendientes', 'Pendientes']] as const

function Short({ summary, by }: { summary: Summary; by: string }) {
  return (
    <div className="summary">
      <p>{summary.resumen}</p>
      {PARTS.map(([key, title]) => !!summary[key].length && <section key={key}>
        <h4>{title}</h4>
        <ul>{summary[key].map((t, i) => <li key={i}>{t}</li>)}</ul>
      </section>)}
      <p className="hint">Lo escribió un programa en el navegador de {by}: puede tener errores.</p>
    </div>
  )
}

export function TranscriptCard({ file }: { file: Attached }) {
  const [open, setOpen] = useState<'summary' | 'text' | null>(null)
  const [text, setText] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [saved, setSaved] = useState<SavedSummary | null>(null)
  const [can, setCan] = useState<'ready' | 'download' | 'no'>('no')
  const [busy, setBusy] = useState(() => !!summarizing(file.id))
  const [download, setDownload] = useState<number | null>(null)
  const [error, setError] = useState('')
  const url = '/api/files/' + file.id

  const load = useCallback(() => api<SavedSummary>(`/files/${file.id}/summary`).then(setSaved, () => {}), [file.id])
  useEffect(() => {
    let gone = false
    fetch(url).then((r) => (r.ok ? r.text() : Promise.reject(new Error())))
      .then((t) => { if (!gone) setText(t) }, () => { if (!gone) setFailed(true) })
    support().then((s) => { if (!gone) setCan(s) })
    load()
    const off = onSummary((id) => {
      if (id !== file.id) return
      setBusy(!!summarizing(id))
      load()
    })
    return () => { gone = true; off() }
  }, [url])

  const create = () => {
    setError('')
    summarize(file.id, setDownload).catch((e) => setError(`No se pudo resumir: ${messageOf(e)}`)).finally(() => setDownload(null))
  }
  // Marked moments come first in the file, so they show here first.
  const first = text?.split('\n').filter((l) => /^(★ )?\[/.test(l)).slice(0, 3) ?? []
  const summary = saved?.summary
  return (
    <div className="transcript-card">
      {!!first.length && <ul>{first.map((l, i) => <li key={i}>{l.replace(/^(★ )?\[[\d:]+\] /, '$1')}</li>)}</ul>}
      <div>
        {summary ? <button type="button" className="primary" onClick={() => setOpen('summary')}>Ver resumen</button>
          : busy ? <span className="working" role="status"><i aria-hidden="true" />{download !== null && download < 1 ? `Descargando el modelo ${Math.round(download * 100)} %` : 'Resumiendo…'}</span>
            : saved && can !== 'no' && <button type="button" className="primary" onClick={create}>Crear resumen</button>}
        <button type="button" onClick={() => setOpen('text')}>Ver transcripción</button>
        <a href={url} download={file.name} aria-label="Descargar .txt">Descargar</a>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {open === 'summary' && summary && <Dialog title="Resumen de la llamada" onClose={() => setOpen(null)}>
        <Short summary={summary} by={saved.by!} />
        <button type="button" onClick={() => setOpen('text')}>Ver transcripción completa</button>
      </Dialog>}
      {open === 'text' && <Dialog title="Transcripción" onClose={() => setOpen(null)}>
        {failed ? <p className="error" role="alert">No se pudo leer la transcripción.</p>
          : text === null ? <p className="hint" role="status">Cargando…</p>
            : <pre className="transcript" tabIndex={0}>{text}</pre>}
        {summary && <button type="button" onClick={() => setOpen('summary')}>Ver resumen</button>}
      </Dialog>}
    </div>
  )
}
