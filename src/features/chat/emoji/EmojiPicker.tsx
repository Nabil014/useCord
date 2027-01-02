import { useDeferredValue, useMemo, useRef, useState } from 'react'
import { IconButton } from '../../../ui/Button.tsx'
import { box, SearchField } from '../../../ui/Field.tsx'
import { Modal } from '../../../ui/Modal.tsx'
import { Hint } from '../../../ui/Text.tsx'
import { SUPER } from '../Reactions.tsx'
import { GROUPS, type Emoji } from './emojiData.ts'
import { findEmojis, inTone, TONES } from './emojis.ts'

const cells = 'grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))]'

/** Every emoji, to react to a message. */
export default function EmojiPicker({ big, onBig, onPick, onClose }: {
  big: boolean; onBig: (big: boolean) => void; onPick: (emoji: string) => void; onClose: () => void
}) {
  const list = useRef<HTMLDivElement>(null)
  const [q, setQ] = useState('')
  const [tone, setTone] = useState(() => Number(localStorage.skinTone) || 0)
  const wanted = useDeferredValue(q)
  const found = useMemo(() => (wanted.trim() ? findEmojis(wanted) : null), [wanted])
  const latest = useRef(onPick)
  latest.current = onPick
  const grid = useMemo(() => {
    const button = (e: Emoji) => {
      const emoji = inTone(e, tone)
      return <button data-slot="button" key={e[0]} type="button" className="h-11 rounded-md text-[26px] leading-none hover:bg-raised focus-visible:bg-raised" title={e[1]} aria-label={e[1]} onClick={() => latest.current(emoji)}>{emoji}</button>
    }
    if (found) return found.length ? <div className={cells}>{found.map(button)}</div> : <Hint>No hay emojis con ese nombre.</Hint>
    return GROUPS.map(([name, emojis]) => <section key={name} aria-label={name} className="[contain-intrinsic-size:auto_1200px] [content-visibility:auto]"><h3 className="px-1 py-2 text-sm font-semibold text-dim">{name}</h3><div className={cells}>{emojis.map(button)}</div></section>)
  }, [found, tone])
  return (
    <Modal title="Elegir emoji" onClose={onClose} className="h-[min(560px,calc(100dvh-24px))] gap-2.5" bar={<>
      <SearchField label="Buscar emoji" value={q} autoFocus maxLength={50} onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
          const first = findEmojis(q)[0]
          if (first) onPick(inTone(first, tone))
        }} />
      <IconButton icon="spark" label="Superreacción" title="Superreacción: estalla en la pantalla de todos" aria-pressed={big} className={SUPER} onClick={() => onBig(!big)} />
    </>}>
      {!found && <div className="flex shrink-0 justify-between overflow-x-auto [scrollbar-width:none]">{GROUPS.map(([name, emojis], i) => (
        <button data-slot="button" key={name} type="button" className="grid size-10 shrink-0 place-items-center rounded-md text-lg hover:bg-raised pointer-coarse:size-11" aria-label={`Ir a ${name.toLowerCase()}`} title={name}
          onClick={() => list.current?.children[i]?.scrollIntoView()}>{emojis[0]![0]}</button>
      ))}</div>}
      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]" ref={list}>{grid}</div>
      <label className="flex shrink-0 items-center justify-between text-sm font-semibold">Tono de piel
        <select data-slot="input" className={box + ' h-10 w-auto'} value={tone} onChange={(e) => { const next = Number(e.target.value); setTone(next); localStorage.skinTone = next }}>
          {TONES.map((name, i) => <option key={name} value={i}>{name}</option>)}
        </select>
      </label>
    </Modal>
  )
}
