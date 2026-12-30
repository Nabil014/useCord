// A finished transcript in the chat: how it starts, and the rest to read here or take as a file.
import { useEffect, useState } from 'react'
import type { Attached } from '../../shared/schema.ts'
import { Dialog } from '../Admin.tsx'

export function TranscriptCard({ file }: { file: Attached }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const url = '/api/files/' + file.id
  useEffect(() => {
    let gone = false
    fetch(url).then((r) => (r.ok ? r.text() : Promise.reject(new Error())))
      .then((t) => { if (!gone) setText(t) }, () => { if (!gone) setFailed(true) })
    return () => { gone = true }
  }, [url])
  // Marked moments come first in the file, so they show here first.
  const first = text?.split('\n').filter((l) => /^(★ )?\[/.test(l)).slice(0, 3) ?? []
  return (
    <div className="transcript-card">
      {!!first.length && <ul>{first.map((l, i) => <li key={i}>{l.replace(/^(★ )?\[[\d:]+\] /, '$1')}</li>)}</ul>}
      <div>
        <button type="button" onClick={() => setOpen(true)}>Ver completa</button>
        <a href={url} download={file.name} aria-label="Descargar .txt">Descargar</a>
      </div>
      {open && <Dialog title="Transcripción" onClose={() => setOpen(false)}>
        {failed ? <p className="error" role="alert">No se pudo leer la transcripción.</p>
          : text === null ? <p className="hint" role="status">Cargando…</p>
            : <pre className="transcript" tabIndex={0}>{text}</pre>}
      </Dialog>}
    </div>
  )
}
