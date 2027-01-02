import { useRef } from 'react'
import { MAX_NOTES, type Notes as Saved } from '../../../shared/schema.ts'
import { ErrorText, Hint } from '../../ui/Text.tsx'
import { useNotes } from './useNotes.ts'

export function Notes({ channelId, notes }: { channelId: string; notes: Saved }) {
  const box = useRef<HTMLTextAreaElement>(null)
  const { text, write, error, saving } = useNotes(channelId, notes, box)
  return <>
    <textarea ref={box} data-slot="input" aria-label="Notas de la sala" value={text} maxLength={MAX_NOTES} onChange={(e) => write(e.target.value)} placeholder={'# Título\n- Un punto'}
      className="min-h-40 w-full flex-1 resize-none rounded-lg border border-field bg-rail p-3 text-[16px] leading-relaxed text-ink placeholder:text-dim focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-focus" />
    <ErrorText>{error}</ErrorText>
    <Hint role="status">{error ? '' : saving ? 'Guardando…' : 'Guardadas. Las ve y las escribe toda la sala.'}</Hint>
  </>
}
