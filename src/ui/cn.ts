import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

/** Joins classes. Between two that say the same thing, the last one stays. */
export const cn = (...classes: ClassValue[]) => twMerge(clsx(classes))
