import type { ReactNode } from 'react'
import { cn } from './cn.ts'

export const Hint = ({ children, className, role }: { children: ReactNode; className?: string; role?: 'status' }) =>
  <p role={role} className={cn('text-sm text-dim', className)}>{children}</p>

/** What went wrong. It is read out as soon as it shows up; with nothing to say, it takes no room. */
export const ErrorText = ({ children, className }: { children: ReactNode; className?: string | undefined }) =>
  children ? <p role="alert" className={cn('text-sm font-medium wrap-anywhere text-bad', className)}>{children}</p> : null

export interface Message { text: string; bad?: boolean }
/** How something just done went, for better or worse. */
export const Result = ({ message, className }: { message: Message | null; className?: string }) => message && (message.bad
  ? <ErrorText className={className}>{message.text}</ErrorText>
  : <p role="status" className={cn('text-sm font-medium text-live', className)}>{message.text}</p>)

/** What a page says when there is nothing else to show in it. */
export const Empty = ({ children, role, className }: { children: ReactNode; role?: 'status' | 'alert'; className?: string }) =>
  <div role={role} className={cn('m-auto grid justify-items-center gap-3.5 p-6 text-center text-dim', className)}>{children}</div>
