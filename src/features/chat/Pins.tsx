import { useState } from 'react'
import type { Message } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { time } from '../../lib/dates.ts'
import { excerpt } from '../../lib/text.ts'
import { IconButton } from '../../ui/Button.tsx'
import { Icon } from '../../ui/Icon.tsx'
import { Modal } from '../../ui/Modal.tsx'
import { ErrorText, Hint } from '../../ui/Text.tsx'

const summary = (m: Message) => excerpt(m.text, '') || m.files[0]?.name

/** Over the chat, only while something is pinned: how many there are and the last one. It opens the whole list. */
export function Pins({ pins, canPin, onPick }: { pins: Message[]; canPin: boolean; onPick: (id: number) => void }) {
  const [open, setOpen] = useState(false)
  return <>
    {pins[0] && <button data-slot="button" type="button" className="flex min-h-10 min-w-0 shrink-0 items-center gap-2 border-b border-line bg-side px-4 text-left text-sm text-dim hover:bg-raised pointer-coarse:min-h-11" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Icon name="pin" size={16} /><b className="shrink-0 font-semibold text-ink">{pins.length === 1 ? '1 mensaje fijado' : `${pins.length} mensajes fijados`}</b>
      <span className="min-w-0 truncate">{pins[0].author}: {summary(pins[0])}</span>
    </button>}
    {open && <PinsDialog pins={pins} canPin={canPin} onClose={() => setOpen(false)} onPick={(id) => { setOpen(false); onPick(id) }} />}
  </>
}

function PinsDialog({ pins, canPin, onPick, onClose }: { pins: Message[]; canPin: boolean; onPick: (id: number) => void; onClose: () => void }) {
  const [error, setError] = useState('')
  const unpin = (id: number) => { setError(''); api(`/messages/${id}/pin`, { method: 'DELETE' }).catch((e) => setError(messageOf(e))) }
  return (
    <Modal title="Mensajes fijados" size="lg" onClose={onClose}>
      <ErrorText>{error}</ErrorText>
      {!pins.length && <Hint>No hay mensajes fijados.</Hint>}
      <ul className="-mx-2 grid gap-1 overflow-y-auto px-2">{pins.map((m) => (
        <li key={m.id} className="flex items-center gap-1 rounded-lg bg-side pr-1.5 hover:bg-raised">
          <button data-slot="button" type="button" title="Ir al mensaje" className="grid min-w-0 flex-1 gap-0.5 rounded-lg px-3.5 py-2.5 text-left" onClick={() => onPick(m.id)}>
            <small>{m.author} · {time.format(m.created)}{m.pinnedBy && ` · Fijado por ${m.pinnedBy}`}</small>
            <span className="line-clamp-3 wrap-anywhere">{summary(m)}</span>
          </button>
          {canPin && <IconButton icon="close" size={16} label={`Desfijar el mensaje de ${m.author}`} title="Desfijar" onClick={() => unpin(m.id)} />}
        </li>
      ))}</ul>
    </Modal>
  )
}
