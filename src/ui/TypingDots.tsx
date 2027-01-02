import { cn } from './cn.ts'

/** Someone is writing in a conversation you don't have open. `who` is what is read out and shown on hover. */
export function TypingDots({ who, className }: { who: string | undefined; className?: string }) {
  return who ? <span className={cn('dots', className)} role="img" aria-label={who} title={who}><i /><i /><i /></span> : null
}
