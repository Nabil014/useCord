import { useState, type ComponentProps, type ReactNode } from 'react'
import { cn } from './cn.ts'
import { IconButton } from './Button.tsx'

export const box = 'h-11.5 w-full rounded-lg border border-field bg-rail px-3.5 text-[16px] font-normal text-ink placeholder:text-dim focus-visible:border-focus focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-focus'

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

/** What to look for. Its name is only read out: the placeholder already says it. */
export function SearchField({ label, className, ...input }: ComponentProps<'input'> & { label: string }) {
  return <input data-slot="input" type="search" aria-label={label} placeholder={label} autoComplete="off" {...input} className={cn(box, 'min-w-0', className)} />
}

/** A list to choose one from, with its name above. */
export function Select({ label, className, ...select }: ComponentProps<'select'> & { label: string }) {
  return <label className="grid gap-1.5 text-sm font-semibold text-ink">{label}<select data-slot="input" {...select} className={cn(box, className)} /></label>
}

/** Something that is on or off. */
export function Check({ children, className, ...input }: ComponentProps<'input'>) {
  return (
    <label className={cn('flex min-h-9 cursor-pointer items-center gap-2.5 font-medium text-ink has-disabled:cursor-default has-disabled:opacity-60 pointer-coarse:min-h-11', className)}>
      <input data-slot="input" type="checkbox" {...input} className="size-4.5 shrink-0 accent-link" /><span className="min-w-0 wrap-anywhere">{children}</span>
    </label>
  )
}

/** A file to pick from the device. */
export function FileField({ className, ...props }: ComponentProps<typeof Field>) {
  return <Field type="file" {...props} className={cn('h-auto border-dashed bg-transparent p-2 text-sm file:mr-3 file:min-h-8 file:cursor-pointer file:rounded-md file:border-0 file:bg-raised file:px-3 file:font-semibold file:text-ink', className)} />
}

/** Several things that go together under one name. */
export const Fieldset = ({ legend, children }: { legend: ReactNode; children: ReactNode }) =>
  <fieldset className="grid min-w-0 gap-2"><legend className="mb-2 text-sm font-semibold text-dim">{legend}</legend>{children}</fieldset>
