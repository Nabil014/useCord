// What goes under a message that everyone has to know about, or that called everyone.
import { useEffect, useState } from 'react'
import type { Channel, Message } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import type { Subscribe } from '../../lib/events.ts'
import { attempt, dropAnnouncement, open } from '../../store/actions.ts'
import { usePick } from '../../store/store.ts'
import { Button } from '../../ui/Button.tsx'
import { Icon } from '../../ui/Icon.tsx'

/** How far each person has read, in a channel of announcements. Nothing in the others. */
export function useReaders(channel: Channel, subscribe: Subscribe) {
  const [readers, setReaders] = useState<Record<string, number> | null>(null)
  const watched = channel.mode === 'announce'
  useEffect(() => {
    if (!watched) return setReaders(null)
    let current = true
    const load = () => { api<Record<string, number>>(`/channels/${channel.id}/readers`).then((r) => { if (current) setReaders(r) }, () => {}) }
    load()
    const stop = subscribe((e) => {
      if (e.t === 'reconnected' || e.t === 'members') load()
      if (e.t === 'seen' && e.channelId === channel.id) setReaders((r) => r && { ...r, [e.userId]: Math.max(r[e.userId] ?? 0, e.id) })
    })
    return () => { current = false; stop() }
  }, [channel.id, watched])
  return readers
}

/** «Enterado» tells its author, and takes it out of your day. */
export const acknowledge = (id: number) => attempt(async () => { await api(`/messages/${id}/ack`, { method: 'PUT' }); dropAnnouncement(id) })

export function Seen({ m, readers, me }: { m: Message; readers: Record<string, number>; me: string }) {
  const others = Object.entries(readers).filter(([id]) => id !== m.userId), seen = others.filter(([, last]) => last >= m.id).length
  const mine = m.acks.includes(me)
  return (
    <div className="mt-1.5 mb-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {m.userId !== me && (mine ? <span className="flex items-center gap-1 text-sm font-semibold text-live"><Icon name="check" size={16} />Enterado</span>
        : <Button size="sm" look="primary" onClick={() => acknowledge(m.id)}>Enterado</Button>)}
      <span className="text-sm text-dim">Visto por {seen} de {others.length}{!!m.acks.length && ` · ${m.acks.length} ${m.acks.length === 1 ? 'enterado' : 'enterados'}`}</span>
    </div>
  )
}

/** The call a message opened: a button to go in while there is someone. */
export function CallLine({ roomId, created }: { roomId: string; created: number }) {
  const { channels, presence, callId } = usePick('channels', 'presence', 'callId')
  const room = channels.find((c) => c.id === roomId), people = Object.values(presence.voice).filter((id) => id === roomId).length
  const [now, setNow] = useState(Date.now)
  const waiting = !people && now - created < 60_000 // Whoever calls is still on their way in.
  useEffect(() => { if (waiting) { const timer = setTimeout(() => setNow(Date.now()), created + 60_000 - now + 50); return () => clearTimeout(timer) } }, [waiting, now])
  return (
    <div className="mt-1.5 mb-1 flex w-fit max-w-full flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-raised px-3 py-2">
      <span className="flex items-center gap-2 font-semibold"><Icon name="phone" size={16} className={room && (people || waiting) ? 'text-live' : 'text-dim'} />
        {room && people ? `Llamada en marcha · ${people} ${people === 1 ? 'persona' : 'personas'}` : room && waiting ? 'Llamando a todos…' : 'La llamada terminó'}</span>
      {room && !!(people || waiting) && callId !== roomId && <Button size="sm" look="primary" onClick={() => open(room)}>Unirme</Button>}
    </div>
  )
}
