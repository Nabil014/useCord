// The narrow bar on the left: private messages, whoever wrote to you, and the team.
import type { Channel, ServerProfile, Unread } from '../shared/schema.ts'
import { Icon, Mark } from './Icon.tsx'
import { Avatar } from './Person.tsx'

export type View = 'team' | 'direct'

export function Rail({ server, view, direct, unread, inVoice, onView, onOpen }: {
  server: ServerProfile; view: View; direct: Channel[]; unread: Record<string, Unread>
  /** You are in one of the team's voice rooms. */
  inVoice: boolean; onView: (v: View) => void; onOpen: (c: Channel) => void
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
      <button aria-label={server.name} title={inVoice ? server.name + ' · estás en un canal de voz' : server.name} aria-description={inVoice ? 'Estás en un canal de voz' : undefined}
        aria-pressed={view === 'team'} onClick={() => onView('team')}>
        {server.avatar ? <img src={`/api/server/avatar?v=${server.avatar}`} alt="" /> : <Mark size={28} />}{inVoice && <span className="in-voice" aria-hidden="true"><Icon name="voice" size={13} /></span>}
      </button>
    </div>
  )
}
