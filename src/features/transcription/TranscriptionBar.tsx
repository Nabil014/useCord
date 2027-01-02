// The notice everyone in the call sees while it is being written down, with what you can do about it.
import { useState, type RefObject } from 'react'
import { Button } from '../../ui/Button.tsx'
import { cn } from '../../ui/cn.ts'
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
    <section className={cn('flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl bg-high py-2 pr-2.5 pl-3.5 text-sm', asking && 'outline-2 -outline-offset-2 outline-accent')} aria-label="Transcripción">
      <div className="flex min-w-0 flex-[1_1_320px] flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className="size-2.5 shrink-0 rounded-full bg-red" aria-hidden="true" />
        <b className="font-semibold">Transcribiendo</b>
        <time className="text-sm text-ink tabular-nums" aria-label="Tiempo">{clock(elapsed)}</time>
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
      <div className="flex flex-wrap gap-2 max-md:grid max-md:w-full max-md:grid-cols-2 max-md:[&>:last-child:nth-child(odd)]:col-span-full">
        {!t.phone && t.accepted !== true && <Button size="sm" look="primary" onClick={() => t.reply(true)}>Anotarme</Button>}
        {asking ? <Button size="sm" onClick={() => t.reply(false)}>No</Button> : <>
          <Button size="sm" onClick={mark} title="Sale destacado en la transcripción">{marked ? '✓ Marcado' : '★ Marcar momento'}</Button>
          <Button size="sm" aria-pressed={text} onClick={onText}>{text ? 'Ocultar texto' : 'Ver texto'}</Button>
          {writing && <Button size="sm" onClick={() => t.reply(false)}>No anotarme</Button>}
        </>}
        <Button size="sm" onClick={t.stop}>Terminar</Button>
      </div>
    </section>
  )
}
