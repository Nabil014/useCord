// A room seen from outside: who is in and what it is about, before entering.
import { TEMPLATES, type Channel, type Member } from '../../../shared/schema.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { Button } from '../../ui/Button.tsx'
import type { Subscribe } from '../../lib/events.ts'
import { Check } from '../../ui/Field.tsx'
import { Icon } from '../../ui/Icon.tsx'
import { RoomClock } from '../../ui/RoomClock.tsx'
import { set, useApp } from '../../store/store.ts'
import { RoomPast, useRoomWork } from '../meeting/index.ts'

/** `strip`: over its chat, in one line. */
export function RoomView({ channel, people, topic, since, strip, subscribe, nameOf, onEnter, onTemplate }: { channel: Channel; people: Member[]; topic: string | undefined; since: number | undefined; strip: boolean; subscribe: Subscribe; nameOf: (id: string) => string; onEnter: () => void; onTemplate: () => void }) {
  const work = useRoomWork(channel.id, subscribe, !channel.guest && !strip), template = work?.live?.template
  const muted = useApp((s) => s.entry.muted)
  const full = people.length >= channel.maxPeople
  const enter = <Button look="primary" size={strip ? 'sm' : 'md'} disabled={full} onClick={onEnter}>{full ? 'Sala llena' : 'Entrar'}</Button>
  if (strip) return <div className="flex shrink-0 items-center justify-center gap-3 border-b border-line bg-side px-4 py-2.5"><p>No estás en esta sala.</p>{enter}</div>
  return (
    <div className="m-auto grid max-h-full w-full max-w-120 justify-items-center gap-5 overflow-y-auto p-6 text-center">
      <div className="grid gap-1">
        <p className="text-xl font-bold text-balance wrap-anywhere">{topic || (template && people.length ? TEMPLATES[template].name : '') || (people.length ? people.length === 1 ? 'Hay una persona dentro' : `Hay ${people.length} personas dentro` : 'No hay nadie ahora')}</p>
        {channel.purpose && <p className="text-dim wrap-anywhere">{channel.purpose}</p>}
        {since !== undefined && !!people.length && <p className="text-sm text-dim">Con gente desde hace <RoomClock since={since} /></p>}
      </div>
      {!!people.length && <ul className="flex flex-wrap justify-center gap-x-5 gap-y-3" aria-label="Quién está">{people.map((m) =>
        <li key={m.id} className="grid w-18 justify-items-center gap-1.5"><Avatar id={m.id} name={m.name} /><span className="w-full truncate text-sm font-medium">{m.name}</span></li>)}</ul>}
      <div className="flex flex-wrap justify-center gap-2">{enter}{!people.length && !channel.guest && <Button onClick={onTemplate}><Icon name="template" size={18} />Usar una plantilla</Button>}</div>
      {people.length ? <p className="text-sm text-dim">Entras con el micrófono apagado.</p> : <Check checked={muted} onChange={(e) => set({ entry: { muted: e.target.checked } })}>Entrar con el micrófono apagado</Check>}
      {work && <RoomPast pending={work.pending} past={work.past} nameOf={nameOf} />}
    </div>
  )
}
