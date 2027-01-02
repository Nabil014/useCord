// Your private messages and groups.
import type { Channel } from '../../shared/schema.ts'
import { GroupFace } from '../features/groups/index.ts'
import { open } from '../store/actions.ts'
import { channelOf, useOnline } from '../store/selectors.ts'
import { useApp, usePick } from '../store/store.ts'
import { Avatar } from '../ui/Avatar.tsx'
import { TypingDots } from '../ui/TypingDots.tsx'

export function DirectList({ conversations, writing }: { conversations: Channel[]; writing: Record<string, string> }) {
  const { members, unread } = usePick('members', 'unread')
  const current = useApp(channelOf)?.id, online = useOnline()
  return (
    <section aria-label="Mensajes privados">
      {!conversations.length && <p className="hint">Aún no tienes conversaciones. Empieza una desde la lista de miembros o crea un grupo con «+».</p>}
      <ul>{conversations.map((c) => (
        <li key={c.id}><div className={'channel talk' + (current === c.id ? ' active' : '')}>
          <button onClick={() => open(c)} aria-current={current === c.id ? 'page' : undefined}>
            <span className="face">{c.group ? <GroupFace /> : <Avatar id={c.peer!} name={c.name} online={online.has(c.peer!)} />}<TypingDots who={writing[c.id]} /></span>
            <span className="name">{c.name}<small>{c.group ? `${c.group.people.length + 1} ${c.group.people.length ? 'personas' : 'persona'}` : members.find((m) => m.id === c.peer)?.status}</small></span>
            {!!unread[c.id]?.count && <b className="badge">{unread[c.id]!.count}</b>}
          </button>
        </div></li>
      ))}</ul>
    </section>
  )
}
