import { useEffect, useRef, type ReactNode } from 'react'
import { IconButton } from './Button.tsx'
import { cn } from './cn.ts'

const WIDTH = { md: 'w-[min(460px,calc(100vw-24px))]', lg: 'w-[min(640px,calc(100vw-24px))]', xl: 'w-[min(760px,calc(100vw-24px))]' }

/** How every window looks. */
export const frame = (size: keyof typeof WIDTH = 'md') =>
  cn('m-auto max-h-[calc(100dvh-24px)] flex-col overflow-hidden rounded-2xl bg-surface p-0 text-ink shadow-pop backdrop:bg-black/55 open:flex', WIDTH[size])

/** A window over the page. The browser's own <dialog> keeps the focus inside and closes with Escape.
    `bar` goes beside the button that closes it; without one, `title` does. */
export function Modal({ title, bar, size, onClose, className, children }: {
  title: string; bar?: ReactNode; size?: keyof typeof WIDTH; onClose: () => void; className?: string; children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current!.showModal() }, [])
  return (
    <dialog ref={ref} data-slot="modal" onClose={onClose} aria-label={title}
      className={cn(frame(size), 'gap-4 p-5 max-sm:p-4', className)}>
      <header className="flex shrink-0 items-center gap-2">
        {bar ?? <h2 className="min-w-0 flex-1 text-lg font-bold wrap-anywhere">{title}</h2>}
        <IconButton icon="close" label="Cerrar" className="-mr-1.5" onClick={onClose} />
      </header>
      {children}
    </dialog>
  )
}
