import { edit } from '../../store/actions.ts'

/** Asking and reporting share a window, so each is one click from the other. What was being written stays. */
export const Tabs = ({ now }: { now: 'ask' | 'report' }) => (
  <div role="group" aria-label="Qué quieres hacer" className="grid grid-cols-2 gap-1 rounded-lg bg-raised p-1">
    {([['ask', 'Avisar'], ['report', 'Mi reporte']] as const).map(([kind, label]) => (
      <button key={kind} data-slot="button" type="button" aria-pressed={now === kind} onClick={() => { if (now !== kind) edit({ kind }) }}
        className="min-h-9 rounded-md text-sm font-semibold text-dim hover:text-ink aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-sm pointer-coarse:min-h-11">{label}</button>
    ))}
  </div>
)
