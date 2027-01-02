import { useEffect, useState } from 'react'
import { ErrorText, Hint } from '../../ui/Text.tsx'

/** The whole text of a finished transcript. */
export function TranscriptText({ fileId }: { fileId: string }) {
  const [text, setText] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let gone = false
    fetch('/api/files/' + fileId).then((r) => (r.ok ? r.text() : Promise.reject(new Error()))).then((t) => { if (!gone) setText(t) }, () => { if (!gone) setFailed(true) })
    return () => { gone = true }
  }, [fileId])
  return failed ? <ErrorText>No se pudo leer la transcripción.</ErrorText> : text === null ? <Hint role="status">Cargando…</Hint>
    : <pre className="max-h-[40dvh] overflow-auto rounded-lg bg-side px-3.5 py-3 font-sans text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap" tabIndex={0} aria-label="Texto de la transcripción">{text}</pre>
}
