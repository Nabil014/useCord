import { useEffect, useRef, type RefObject } from 'react'

/** Closes what is open when you press Escape or click outside the box it belongs to. */
export function useDismiss<T extends HTMLElement>(open: boolean, close: () => void): RefObject<T | null> {
  const box = useRef<T>(null)
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) close() }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    addEventListener('pointerdown', outside)
    addEventListener('keydown', escape)
    return () => { removeEventListener('pointerdown', outside); removeEventListener('keydown', escape) }
  }, [open])
  return box
}
