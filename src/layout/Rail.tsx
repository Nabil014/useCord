// The narrow bar on the left: private messages, whoever wrote to you, and the team.
import type { Channel, ServerProfile, Unread } from '../../shared/schema.ts'
import { typingText } from '../features/chat/index.ts'
import { GroupFace } from '../features/groups/index.ts'
import type { View } from '../store/store.ts'
import { Avatar } from '../ui/Avatar.tsx'
import { Icon, Mark } from '../ui/Icon.tsx'
import { TypingDots } from '../ui/TypingDots.tsx'

export function Rail({ server, view, direct, unread, writing, inVoice, onView, onOpen }: {
  server: ServerProfile; view: View; direct: Channel[]; unread: Record<string, Unread>
  writing: Record<string, string>
  /** You are in one of the team's voice rooms. */
  inVoice: boolean; onView: (v: View) => void; onOpen: (c: Channel) => void
}) {
  const waiting = direct.filter((c) => unread[c.id]?.count)
  // Whoever has no avatar here shows on the button of the private messages, while their list is out of sight.
  const hidden = view === 'team' ? typingText(direct.filter((c) => writing[c.id] && !unread[c.id]?.count).map((c) => c.name)) : ''
  return (
    <div className="rail">
      <button aria-label="Mensajes privados" title="Mensajes privados" aria-pressed={view === 'direct'} aria-description={hidden || undefined}
        onClick={() => onView('direct')}><Icon name="chat" size={24} /><TypingDots who={hidden} /></button>
      {!!waiting.length && <ul aria-label="Mensajes sin leer">{waiting.map((c) => (
        <li key={c.id}><button aria-label={`${c.name}, ${unread[c.id]!.count} sin leer`} title={c.name} aria-description={writing[c.id]} onClick={() => onOpen(c)}>
          {c.group ? <GroupFace /> : <Avatar id={c.peer!} name={c.name} />}<b className="badge">{unread[c.id]!.count}</b><TypingDots who={writing[c.id]} />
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
