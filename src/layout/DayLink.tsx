// What is at hand from anywhere: asking someone for something, your day, who can talk and what was decided.
import { edit, showDay, showDecisions, showWho } from '../store/actions.ts'
import { waitingOf } from '../store/selectors.ts'
import { useApp } from '../store/store.ts'
import { Icon } from '../ui/Icon.tsx'
import { row } from './row.ts'

export function DayLink() {
  const view = useApp((s) => s.view), here = view === 'day' || view === 'crew', waiting = useApp(waitingOf)
  return (
    <div className="shrink-0 px-2">
      <button data-slot="button" type="button" className={row} onClick={() => edit({ kind: 'ask' })}><Icon name="hand" size={18} />Pedir ayuda</button>
      <button data-slot="button" type="button" className={row + (here ? ' bg-high text-ink' : '')} aria-current={here ? 'page' : undefined} onClick={showDay}>
        <Icon name="sun" size={18} /><span className="flex-1">Mi día</span>
        {!!waiting && <b data-slot="badge" className="min-w-4.5 rounded-md bg-accent px-1.5 text-center text-xs leading-[18px] font-bold text-on-accent tabular-nums">{waiting}<span className="sr-only"> por atender</span></b>}
      </button>
      <button data-slot="button" type="button" className={row + (view === 'people' ? ' bg-high text-ink' : '')} aria-current={view === 'people' ? 'page' : undefined} onClick={showWho}><Icon name="users" size={18} />Personas</button>
      <button data-slot="button" type="button" className={row + (view === 'decisions' ? ' bg-high text-ink' : '')} aria-current={view === 'decisions' ? 'page' : undefined} onClick={showDecisions}><Icon name="decided" size={18} />Decisiones</button>
    </div>
  )
}
