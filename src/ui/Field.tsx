import { useState, type ComponentProps, type ReactNode } from 'react'
import { cn } from './cn.ts'
import { IconButton } from './Button.tsx'

const box = 'h-11.5 w-full rounded-lg border border-field bg-rail px-3.5 text-[16px] font-normal text-ink placeholder:text-dim focus-visible:border-focus focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-focus'

/** A text field with its name above, and below, if it helps, what it is for. */
export function Field({ label, hint, className, ...input }: ComponentProps<'input'> & { label: string; hint?: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <label className="grid gap-1.5 text-sm font-semibold text-ink">{label}<input data-slot="input" {...input} className={cn(box, className)} /></label>
      {hint && <p className="text-sm text-dim">{hint}</p>}
    </div>
  )
}

/** A password field with an eye to check what was typed. The button stays outside the label, so it isn't part of the field's name. */
export function Password({ label, ...input }: ComponentProps<'input'> & { label: string }) {
  const [shown, setShown] = useState(false)
  return (
    <div className="relative">
      <label className="grid gap-1.5 text-sm font-semibold text-ink">{label}
        <input data-slot="input" {...input} className={box + ' pr-12 [&::-ms-reveal]:hidden'} type={shown ? 'text' : 'password'} autoCapitalize="none" spellCheck={false} /></label>
      <IconButton icon={shown ? 'eyeOff' : 'eye'} label={`Mostrar ${label.toLowerCase()}`} title={shown ? 'Ocultar' : 'Mostrar'} aria-pressed={shown}
        className="absolute right-px bottom-px size-11 aria-pressed:bg-transparent" onClick={() => setShown(!shown)} />
    </div>
  )
}
