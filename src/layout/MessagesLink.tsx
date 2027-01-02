// Your private messages, in the menu, and whoever is waiting for an answer under them.
import { GroupFace } from '../features/groups/index.ts'
import { typingText } from '../features/chat/index.ts'
import { open, showMessages } from '../store/actions.ts'
import { usePick } from '../store/store.ts'
import { Avatar } from '../ui/Avatar.tsx'
import { Badge } from '../ui/Badge.tsx'
import { Icon } from '../ui/Icon.tsx'
import { TypingDots } from '../ui/TypingDots.tsx'

const row = 'flex min-h-9 w-full items-center gap-2.5 rounded-md px-2 text-left font-medium text-dim transition-colors hover:bg-raised hover:text-ink pointer-coarse:min-h-11'

export function MessagesLink({ writing }: { writing: Record<string, string> }) {
  const { view, channels, unread } = usePick('view', 'channels', 'unread')
  const direct = channels.filter((c) => c.direct), waiting = direct.filter((c) => unread[c.id]?.count)
  const here = view === 'direct'
  // Whoever has no row here shows on the link, while their list is out of sight.
  const hidden = here ? '' : typingText(direct.filter((c) => writing[c.id] && !unread[c.id]?.count).map((c) => c.name))
  return (
    <div className="shrink-0 px-2">
      <button data-slot="button" type="button" className={row + (here ? ' bg-high text-ink' : '')} aria-current={here ? 'page' : undefined} onClick={showMessages}>
        <Icon name="chat" size={18} /><span className="flex-1">Mensajes</span><TypingDots who={hidden} />
      </button>
      {!here && !!waiting.length && <ul aria-label="Mensajes sin leer" className="mt-0.5">{waiting.map((c) => (
        <li key={c.id}><button data-slot="button" type="button" className={row + ' pl-3 text-ink'} aria-label={`${c.name}, ${unread[c.id]!.count} sin leer`} aria-description={writing[c.id]} onClick={() => open(c)}>
          <span className="small-face">{c.group ? <GroupFace /> : <Avatar id={c.peer!} name={c.name} />}</span>
          <span className="flex-1 truncate font-semibold">{c.name}</span><TypingDots who={writing[c.id]} /><Badge unread={unread[c.id]} />
        </button></li>
      ))}</ul>}
    </div>
  )
}
