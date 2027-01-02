import { useEffect, useRef, useState } from 'react'
import type { Channel, Member, Message } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { excerpt, fold } from '../../lib/text.ts'
import { Icon } from '../../ui/Icon.tsx'

interface Props { message: Message; channels: Channel[]; members: Member[]; onClose: () => void }

/** Where to send a copy of a message: the channels you see and the people of the team, one or several. */
export function Forward({ message, channels, members, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [q, setQ] = useState('')
  const [sent, setSent] = useState<Record<string, 'sending' | 'sent'>>({})
  const [error, setError] = useState('')
  useEffect(() => { ref.current!.showModal() }, [])
  // A person is listed once, with or without a conversation started.
  const places = [
    ...channels.map((c) => ({ key: c.peer ?? c.id, name: c.type === 'text' && !c.direct ? '#' + c.name : c.name, icon: c.group ? 'users' as const : c.direct ? 'user' as const : c.type === 'voice' ? 'voice' as const : 'hash' as const, channel: c.id as string | null })),
    ...members.filter((m) => !channels.some((c) => c.peer === m.id)).map((m) => ({ key: m.id, name: m.name, icon: 'user' as const, channel: null })),
  ].filter((p) => fold(p.name).includes(fold(q.trim())))
  const send = async ({ key, channel }: { key: string; channel: string | null }) => {
    setError('')
    setSent((s) => ({ ...s, [key]: 'sending' }))
    try {
      const to = channel ?? (await api<Channel>('/direct/' + key, { method: 'POST' })).id
      await api(`/messages/${message.id}/forward`, { method: 'POST', body: { to } })
      setSent((s) => ({ ...s, [key]: 'sent' }))
    } catch (e) {
      setError(messageOf(e))
      setSent(({ [key]: _, ...rest }) => rest)
    }
  }
  return (
    <dialog ref={ref} className="search forward" onClose={onClose} aria-label="Reenviar mensaje">
      <div className="row"><h2>Reenviar mensaje</h2><button onClick={onClose}>Cerrar</button></div>
      <p className="hint">{message.author}: {excerpt(message.text, '') || message.files[0]?.name}</p>
      <input type="search" value={q} autoFocus maxLength={100} placeholder="Buscar canal o persona" aria-label="Buscar canal o persona" onChange={(e) => setQ(e.target.value)} />
      {error && <p className="error" role="alert">{error}</p>}
      {!places.length && <p className="hint">No hay resultados.</p>}
      <ul>{places.map((p) => (
        <li key={p.key}>
          <Icon name={p.icon} size={16} /><span>{p.name}</span>
          <button aria-label={`${sent[p.key] === 'sent' ? 'Enviado' : 'Enviar'} a ${p.name}`} disabled={!!sent[p.key]} onClick={() => send(p)}>{sent[p.key] === 'sent' ? 'Enviado' : 'Enviar'}</button>
        </li>
      ))}</ul>
    </dialog>
  )
}
