import type { ComponentProps } from 'react'
import { cn } from './cn.ts'

/** One of several looks to choose from: a sample of it, and its name. */
export function Option({ className, ...props }: ComponentProps<'button'>) {
  return <button data-slot="button" type="button" {...props} className={cn(
    'grid min-h-14 min-w-0 place-items-center gap-1.5 rounded-lg bg-raised px-1 py-2 text-sm font-semibold transition-colors hover:bg-high',
    'aria-pressed:ring-2 aria-pressed:ring-link aria-pressed:ring-offset-2 aria-pressed:ring-offset-surface', className)} />
}
