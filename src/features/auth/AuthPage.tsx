// The page around signing in: the form on one side and, where there is room, what you will find inside.
import type { ReactNode } from 'react'
import { Link } from 'wouter'
import { DAY } from '../../lib/address.ts'
import { Mark } from '../../ui/Icon.tsx'

const PEOPLE = [['M', '#ff9dc0'], ['L', '#6cc5ff'], ['S', '#ffd34e'], ['D', '#b7a2ff']] as const

/** With `onHome`, the logo goes back to the landing page. */
export function AuthPage({ aside, onHome, children }: { aside?: ReactNode; onHome?: () => void; children: ReactNode }) {
  const logo = <><span className="grid size-8 place-items-center rounded-md bg-accent text-on-accent"><Mark size={19} /></span>useCord</>, row = 'flex items-center gap-2.5 text-lg font-bold'
  return (
    <main className="grid min-h-dvh bg-surface lg-auth:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <section className="flex min-w-0 flex-col px-5 py-6 sm:px-10">
        {onHome ? <Link href={DAY} title="Ver la portada" onClick={onHome} className={row + ' min-h-11 self-start rounded-md'}>{logo}</Link> : <p className={row}>{logo}</p>}
        <div className="m-auto grid w-full max-w-100 gap-4 py-8">{children}</div>
      </section>
      <section className="on-shell hidden content-center gap-5 overflow-hidden bg-side px-[clamp(24px,5vw,72px)] py-10 lg-auth:grid" aria-hidden="true">
        {aside ?? <>
          <p className="max-w-[14ch] text-[clamp(34px,3.6vw,52px)] leading-[1.04] font-bold tracking-tight text-balance">Una sala abierta para cada equipo.</p>
          <p className="max-w-[40ch] text-base text-dim">Mira quién está, entra con un clic y deja por escrito lo que se decidió.</p>
          <div className="mt-4 grid max-w-110 gap-4 rounded-2xl bg-accent p-5 text-on-accent">
            <div className="flex items-baseline gap-3"><strong className="text-xl">Revisión semanal</strong><span className="ml-auto font-semibold tabular-nums">24 min</span></div>
            <div className="flex items-center">
              {PEOPLE.map(([letter, color]) => <span key={letter} className="-mr-2 grid size-13 place-items-center rounded-full border-3 border-accent text-lg font-bold" style={{ background: color }}>{letter}</span>)}
              <span className="ml-6 text-sm font-medium">4 personas hablando</span>
            </div>
          </div>
        </>}
      </section>
    </main>
  )
}
