import type { ReactNode } from 'react'

/** A part of the day, with its name and what can be done in it. */
export const Part = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => (
  <section aria-label={title} className="min-w-0">
    <header className="flex min-h-11 items-center gap-2 border-b border-line"><h3 className="min-w-0 flex-1 text-lg font-bold">{title}</h3>{action}</header>
    {children}
  </section>
)
