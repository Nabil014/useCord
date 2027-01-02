import type { Unread } from '../../shared/schema.ts'
import { cn } from './cn.ts'

/** How many messages wait for you. In red when they name you; faded when you silenced the channel. */
export function Badge({ unread, silenced, className }: { unread: Unread | undefined; silenced?: boolean; className?: string }) {
  if (!unread?.count) return null
  return (
    <b data-slot="badge" className={cn('min-w-4.5 shrink-0 rounded-md px-1.5 text-center text-xs leading-[18px] font-bold tabular-nums',
      silenced ? 'bg-high text-dim' : unread.mentions ? 'bg-red text-white' : 'bg-accent text-on-accent', className)}>
      {!!unread.mentions && '@ '}{unread.count}
    </b>
  )
}
