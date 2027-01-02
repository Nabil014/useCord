// The notice everyone in the call sees while it is being written down, with what you can do about it.
import { useState, type RefObject } from 'react'
import { clock } from './useLive.ts'
import type { Transcription } from './useTranscription.ts'

export function TranscriptionBar({ transcription: t, by, elapsed, meter, muted, text, onText }: {
  transcription: Transcription; by: string; elapsed: number
  /** Moves with your voice. */
  meter: RefObject<HTMLSpanElement | null>
  muted: boolean
  /** Whether the panel with the text is open. */
  text: boolean; onText: () => void
}) {
  const [marked, setMarked] = useState(false)
  if (!t.active) return null
  const asking = !t.phone && t.accepted === null
  const writing = !t.phone && t.accepted === true
  const mark = () => {
    setMarked(true)
    setTimeout(() => setMarked(false), 2000)
    t.mark()
  }
  return (
    <section className={'transcribing' + (asking ? ' asking' : '')} aria-label="Transcripción">
      <div className="state">
        <span className="dot" aria-hidden="true" />
        <b>Transcribiendo</b>
        <time aria-label="Tiempo">{clock(elapsed)}</time>
        {writing && !t.loading && !muted && <span className="meter" ref={meter} aria-hidden="true"><i /><i /><i /><i /><i /></span>}
        <p role="status">
          {t.phone ? 'Desde el teléfono no se anota lo que dices.'
            : asking ? `${by} está transcribiendo. ¿Anotamos también lo que digas?`
              : !t.accepted ? 'Lo que dices no se anota.'
                : t.loading ? 'Cargando, espera un momento…'
                  : muted ? 'Micrófono apagado: no se anota.'
                    : 'Te escuchamos. Habla con normalidad.'}
        </p>
      </div>
      <div className="actions">
        {!t.phone && t.accepted !== true && <button className="primary" onClick={() => t.reply(true)}>Anotarme</button>}
        {asking ? <button onClick={() => t.reply(false)}>No</button> : <>
          <button onClick={mark} title="Sale destacado en la transcripción">{marked ? '✓ Marcado' : '★ Marcar momento'}</button>
          <button aria-pressed={text} onClick={onText}>{text ? 'Ocultar texto' : 'Ver texto'}</button>
          {writing && <button onClick={() => t.reply(false)}>No anotarme</button>}
        </>}
        <button onClick={t.stop}>Terminar</button>
      </div>
    </section>
  )
}
