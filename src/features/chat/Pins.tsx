import { useEffect, useRef, useState } from 'react'
import type { Message } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { time } from '../../lib/dates.ts'
import { excerpt } from '../../lib/text.ts'
import { Icon } from '../../ui/Icon.tsx'

const summary = (m: Message) => excerpt(m.text, '') || m.files[0]?.name

/** Over the chat, only while something is pinned: how many there are and the last one. It opens the whole list. */
export function Pins({ pins, canPin, onPick }: { pins: Message[]; canPin: boolean; onPick: (id: number) => void }) {
  const [open, setOpen] = useState(false)
  return <>
    {pins[0] && <button type="button" className="pins-bar" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Icon name="pin" size={16} /><b>{pins.length === 1 ? '1 mensaje fijado' : `${pins.length} mensajes fijados`}</b>
      <span>{pins[0].author}: {summary(pins[0])}</span>
    </button>}
    {open && <PinsDialog pins={pins} canPin={canPin} onClose={() => setOpen(false)} onPick={(id) => { setOpen(false); onPick(id) }} />}
  </>
}

function PinsDialog({ pins, canPin, onPick, onClose }: { pins: Message[]; canPin: boolean; onPick: (id: number) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState('')
  useEffect(() => { ref.current!.showModal() }, [])
  const unpin = (id: number) => { setError(''); api(`/messages/${id}/pin`, { method: 'DELETE' }).catch((e) => setError(messageOf(e))) }
  return (
    <dialog ref={ref} className="search pins" onClose={onClose} aria-label="Mensajes fijados">
      <div className="row"><h2>Mensajes fijados</h2><button onClick={onClose}>Cerrar</button></div>
      {error && <p className="error" role="alert">{error}</p>}
      {!pins.length && <p className="hint">No hay mensajes fijados.</p>}
      <ul>{pins.map((m) => (
        <li key={m.id}>
          <button title="Ir al mensaje" onClick={() => onPick(m.id)}>
            <small>{m.author} · {time.format(m.created)}{m.pinnedBy && ` · Fijado por ${m.pinnedBy}`}</small>
            <span>{summary(m)}</span>
          </button>
          {canPin && <button className="icon" aria-label={`Desfijar el mensaje de ${m.author}`} title="Desfijar" onClick={() => unpin(m.id)}><Icon name="close" size={16} /></button>}
        </li>
      ))}</ul>
    </dialog>
  )
}
