import { useState } from 'react'
import type { Channel, Member, Message } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { excerpt, fold } from '../../lib/text.ts'
import { Button } from '../../ui/Button.tsx'
import { SearchField } from '../../ui/Field.tsx'
import { Icon } from '../../ui/Icon.tsx'
import { Modal } from '../../ui/Modal.tsx'
import { ErrorText, Hint } from '../../ui/Text.tsx'

interface Props { message: Message; channels: Channel[]; members: Member[]; onClose: () => void }

/** Where to send a copy of a message: the channels you see and the people of the team, one or several. */
export function Forward({ message, channels, members, onClose }: Props) {
  const [q, setQ] = useState('')
  const [sent, setSent] = useState<Record<string, 'sending' | 'sent'>>({})
  const [error, setError] = useState('')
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
    <Modal title="Reenviar mensaje" size="lg" onClose={onClose}>
      <p className="rounded-lg bg-side px-3.5 py-2.5 text-sm text-dim wrap-anywhere">{message.author}: {excerpt(message.text, '') || message.files[0]?.name}</p>
      <SearchField label="Buscar canal o persona" value={q} autoFocus maxLength={100} onChange={(e) => setQ(e.target.value)} />
      <ErrorText>{error}</ErrorText>
      {!places.length && <Hint>No hay resultados.</Hint>}
      <ul className="-mr-2 overflow-y-auto pr-2">{places.map((p) => (
        <li key={p.key} className="flex min-h-12 items-center gap-2.5">
          <Icon name={p.icon} size={16} className="shrink-0 text-dim" /><span className="min-w-0 flex-1 wrap-anywhere">{p.name}</span>
          <Button size="sm" aria-label={`${sent[p.key] === 'sent' ? 'Enviado' : 'Enviar'} a ${p.name}`} disabled={!!sent[p.key]} onClick={() => send(p)}>{sent[p.key] === 'sent' ? 'Enviado' : 'Enviar'}</Button>
        </li>
      ))}</ul>
    </Modal>
  )
}
