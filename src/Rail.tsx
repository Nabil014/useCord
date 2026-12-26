// The narrow bar on the left: private messages, whoever wrote to you, and the team.
import type { Channel, Unread } from '../shared/schema.ts'
import { Icon, Mark } from './Icon.tsx'
import { Avatar } from './Person.tsx'

export type View = 'team' | 'direct'

export function Rail({ view, direct, unread, onView, onOpen }: {
  view: View; direct: Channel[]; unread: Record<string, Unread>; onView: (v: View) => void; onOpen: (c: Channel) => void
}) {
  const waiting = direct.filter((c) => unread[c.id]?.count)
  return (
    <div className="rail">
      <button aria-label="Mensajes privados" title="Mensajes privados" aria-pressed={view === 'direct'} onClick={() => onView('direct')}><Icon name="chat" size={24} /></button>
      {!!waiting.length && <ul aria-label="Mensajes sin leer">{waiting.map((c) => (
        <li key={c.id}><button aria-label={`${c.name}, ${unread[c.id]!.count} sin leer`} title={c.name} onClick={() => onOpen(c)}>
          <Avatar id={c.peer!} name={c.name} /><b className="badge">{unread[c.id]!.count}</b>
        </button></li>
      ))}</ul>}
      <hr />
      <button aria-label="useCord" title="useCord" aria-pressed={view === 'team'} onClick={() => onView('team')}><Mark size={28} /></button>
    </div>
  )
}
