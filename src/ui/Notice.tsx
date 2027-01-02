import type { ReactNode } from 'react'
import { IconButton } from './Button.tsx'
import { cn } from './cn.ts'

/** Something that happened and you should know. It stays until you close it. */
export function Notice({ children, onClose, className }: { children: ReactNode; onClose: () => void; className?: string }) {
  return (
    <p role="alert" className={cn('notice flex shrink-0 items-center gap-3 rounded-lg bg-high py-1 pr-1 pl-3.5 font-medium text-ink', className)}>
      <span className="min-w-0 flex-1 wrap-anywhere">{children}</span><IconButton icon="close" size={16} label="Cerrar aviso" className="size-8" onClick={onClose} />
    </p>
  )
}
