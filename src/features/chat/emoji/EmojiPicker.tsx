import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../../../ui/Icon.tsx'
import { GROUPS, type Emoji } from './emojiData.ts'
import { findEmojis, inTone, TONES } from './emojis.ts'

/** Every emoji, to react to a message. */
export default function EmojiPicker({ big, onBig, onPick, onClose }: {
  big: boolean; onBig: (big: boolean) => void; onPick: (emoji: string) => void; onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [q, setQ] = useState('')
  const [tone, setTone] = useState(() => Number(localStorage.skinTone) || 0)
  useEffect(() => { ref.current!.showModal() }, [])
  const wanted = useDeferredValue(q)
  const found = useMemo(() => (wanted.trim() ? findEmojis(wanted) : null), [wanted])
  const latest = useRef(onPick)
  latest.current = onPick
  const grid = useMemo(() => {
    const button = (e: Emoji) => {
      const emoji = inTone(e, tone)
      return <button key={e[0]} type="button" title={e[1]} aria-label={e[1]} onClick={() => latest.current(emoji)}>{emoji}</button>
    }
    if (found) return found.length ? <div className="emojis">{found.map(button)}</div> : <p className="hint">No hay emojis con ese nombre.</p>
    return GROUPS.map(([name, emojis]) => <section key={name} aria-label={name}><h3>{name}</h3><div className="emojis">{emojis.map(button)}</div></section>)
  }, [found, tone])
  return (
    <dialog ref={ref} className="emoji-picker" onClose={onClose} aria-label="Elegir emoji">
      <div className="row">
        <input type="search" value={q} autoFocus maxLength={50} placeholder="Buscar emoji" aria-label="Buscar emoji" onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
            const first = findEmojis(q)[0]
            if (first) onPick(inTone(first, tone))
          }} />
        <button type="button" className="icon big" aria-label="Superreacción" title="Superreacción: estalla en la pantalla de todos" aria-pressed={big} onClick={() => onBig(!big)}><Icon name="spark" /></button>
        <button type="button" className="icon" aria-label="Cerrar" onClick={onClose}><Icon name="close" /></button>
      </div>
      {!found && <div className="groups">{GROUPS.map(([name, emojis], i) => (
        <button key={name} type="button" className="icon" aria-label={`Ir a ${name.toLowerCase()}`} title={name}
          onClick={() => list.current?.children[i]?.scrollIntoView()}>{emojis[0]![0]}</button>
      ))}</div>}
      <div className="all" ref={list}>{grid}</div>
      <label>Tono de piel
        <select value={tone} onChange={(e) => { const next = Number(e.target.value); setTone(next); localStorage.skinTone = next }}>
          {TONES.map((name, i) => <option key={name} value={i}>{name}</option>)}
        </select>
      </label>
    </dialog>
  )
}
