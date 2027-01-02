// A list of actions that opens from a button. Base UI moves the focus, closes it and keeps it on screen.
import { Menu as Base } from '@base-ui/react/menu'
import type { ReactElement, ReactNode } from 'react'
import { Icon, type IconName } from './Icon.tsx'

/** `trigger` is the button that opens it. */
export function Menu({ trigger, align = 'start', children }: { trigger: ReactElement; align?: 'start' | 'end'; children: ReactNode }) {
  return (
    <Base.Root>
      <Base.Trigger render={trigger} />
      <Base.Portal>
        <Base.Positioner side="bottom" align={align} sideOffset={6} collisionPadding={8} className="z-50">
          <Base.Popup className="max-h-(--available-height) min-w-56 origin-(--transform-origin) overflow-y-auto rounded-xl border border-line bg-surface p-1.5 text-ink shadow-pop outline-0 transition-[opacity,scale] duration-100 data-ending-style:opacity-0 data-starting-style:scale-97 data-starting-style:opacity-0 motion-reduce:transition-none">
            {children}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  )
}

export function MenuItem({ icon, children, onClick }: { icon: IconName; children: ReactNode; onClick: () => void }) {
  return (
    <Base.Item onClick={onClick} className="flex min-h-9 cursor-pointer items-center gap-3 rounded-md px-3 font-medium outline-0 select-none data-highlighted:bg-raised pointer-coarse:min-h-11">
      <Icon name={icon} size={18} className="shrink-0 text-dim" />{children}
    </Base.Item>
  )
}

export const MenuSeparator = () => <Base.Separator className="mx-3 my-1.5 h-px bg-line" />
