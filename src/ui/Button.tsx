import { cva, type VariantProps } from 'class-variance-authority'
import type { ComponentProps } from 'react'
import { cn } from './cn.ts'
import { Icon, type IconName } from './Icon.tsx'

const button = cva('inline-flex shrink-0 items-center justify-center gap-2 font-semibold transition-colors disabled:cursor-default disabled:opacity-50 pointer-coarse:min-h-11', {
  variants: {
    look: {
      primary: 'bg-accent text-on-accent hover:bg-accent/85',
      soft: 'bg-raised text-ink hover:bg-high',
      outline: 'border border-field bg-transparent text-ink hover:bg-hover',
      ghost: 'text-dim hover:bg-raised hover:text-ink',
      danger: 'bg-red text-white hover:bg-red/85',
    },
    size: { md: 'min-h-11 rounded-lg px-5', sm: 'min-h-9 rounded-md px-3.5 text-sm' },
  },
  defaultVariants: { look: 'soft', size: 'md' },
})

export function Button({ look, size, className, type = 'button', ...props }: ComponentProps<'button'> & VariantProps<typeof button>) {
  return <button data-slot="button" type={type} className={cn(button({ look, size }), className)} {...props} />
}

/** A button with only a drawing. Its name is read out, and shown on hover. */
export function IconButton({ icon, label, title = label, size = 20, className, type = 'button', children, ...props }: ComponentProps<'button'> & { icon: IconName; label: string; size?: number }) {
  return (
    <button data-slot="button" type={type} aria-label={label} title={title} {...props} className={cn(
      'relative grid size-9 shrink-0 place-items-center rounded-md text-dim transition-colors hover:bg-raised hover:text-ink aria-expanded:text-ink aria-pressed:bg-mention aria-pressed:text-ink pointer-coarse:size-11', className)}>
      <Icon name={icon} size={size} />{children}
    </button>
  )
}
