// A finished transcript in the chat: how it starts, its summary, and the whole text to read here or take as a file.
import { useCallback, useEffect, useState } from 'react'
import type { Attached } from '../../../shared/schema.ts'
import type { SavedSummary, Summary } from '../../../shared/transcription.ts'
import { api, messageOf } from '../../lib/api.ts'
import { Button } from '../../ui/Button.tsx'
import { Dialog } from '../../ui/Dialog.tsx'
import { Icon } from '../../ui/Icon.tsx'
import { ErrorText, Hint } from '../../ui/Text.tsx'
import { onSummary, summarize, summarizing, support } from './summary.ts'

const PARTS = [['decisiones', 'Decisiones'], ['tareas', 'Tareas'], ['pendientes', 'Pendientes']] as const

function Short({ summary, by }: { summary: Summary; by: string }) {
  return (
    <div className="grid gap-4 wrap-anywhere">
      <p>{summary.resumen}</p>
      {PARTS.map(([key, title]) => !!summary[key].length && <section key={key}>
        <h4 className="mb-1 text-sm font-semibold text-dim">{title}</h4>
        <ul className="grid list-disc gap-1 pl-5">{summary[key].map((t, i) => <li key={i}>{t}</li>)}</ul>
      </section>)}
      <Hint>Lo escribió un programa en el navegador de {by}: puede tener errores.</Hint>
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
    <div className="grid w-[min(460px,100%)] gap-2.5 rounded-xl border border-line bg-side p-3">
      <p className="flex items-center gap-2 font-semibold"><Icon name="transcript" size={18} className="text-link" />Transcripción de la llamada</p>
      {!!first.length && <ul className="grid gap-0.5 text-sm text-dim">{first.map((l, i) => <li key={i} className="truncate">{l.replace(/^(★ )?\[[\d:]+\] /, '$1')}</li>)}</ul>}
      <div className="flex flex-wrap items-center gap-2">
        {summary ? <Button size="sm" look="primary" onClick={() => setOpen('summary')}>Ver resumen</Button>
          : busy ? <span className="inline-flex min-h-9 items-center gap-2 px-1 text-sm font-semibold" role="status"><i aria-hidden="true" className="size-3.5 shrink-0 rounded-full border-2 border-line border-t-link motion-safe:animate-spin" />{download !== null && download < 1 ? `Descargando el modelo ${Math.round(download * 100)} %` : 'Resumiendo…'}</span>
            : saved && can !== 'no' && <Button size="sm" look="primary" onClick={create}>Crear resumen</Button>}
        <Button size="sm" onClick={() => setOpen('text')}>Ver transcripción</Button>
        <a className="inline-flex min-h-9 items-center px-1.5 text-sm font-semibold underline-offset-2 hover:underline pointer-coarse:min-h-11" href={url} download={file.name} aria-label="Descargar .txt">Descargar</a>
      </div>
      <ErrorText>{error}</ErrorText>
      {open === 'summary' && summary && <Dialog title="Resumen de la llamada" size="lg" onClose={() => setOpen(null)}>
        <Short summary={summary} by={saved.by!} />
        <Button size="sm" className="justify-self-start" onClick={() => setOpen('text')}>Ver transcripción completa</Button>
      </Dialog>}
      {open === 'text' && <Dialog title="Transcripción" size="lg" onClose={() => setOpen(null)}>
        {failed ? <ErrorText>No se pudo leer la transcripción.</ErrorText>
          : text === null ? <Hint role="status">Cargando…</Hint>
            : <pre className="max-h-[60dvh] overflow-auto rounded-lg bg-side px-3.5 py-3 font-sans text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap" tabIndex={0}>{text}</pre>}
        {summary && <Button size="sm" className="justify-self-start" onClick={() => setOpen('summary')}>Ver resumen</Button>}
      </Dialog>}
    </div>
  )
}
