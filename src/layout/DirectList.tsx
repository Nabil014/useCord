// Your private messages and groups, beside the open one. On a phone they take turns.
import { GroupFace } from '../features/groups/index.ts'
import { stateText } from '../lib/people.ts'
import { edit, open } from '../store/actions.ts'
import { channelOf, useOnline } from '../store/selectors.ts'
import { set, useApp, usePick } from '../store/store.ts'
import { Avatar } from '../ui/Avatar.tsx'
import { Badge } from '../ui/Badge.tsx'
import { Button, IconButton } from '../ui/Button.tsx'
import { cn } from '../ui/cn.ts'
import { TypingDots } from '../ui/TypingDots.tsx'

export function DirectList({ writing }: { writing: Record<string, string> }) {
  const { channels, members, unread } = usePick('channels', 'members', 'unread')
  const current = useApp(channelOf)?.id, online = useOnline()
  const conversations = channels.filter((c) => c.direct)
  const about = (id: string | null | undefined) => {
    const m = members.find((x) => x.id === id)
    return m?.status || (m && online.has(m.id) ? stateText(m) : 'Sin conexión')
  }
  return (
    <section aria-label="Mensajes privados" className={cn('flex min-h-0 w-75 shrink-0 flex-col border-r border-line max-md:w-full max-md:border-0', current && 'max-md:hidden')}>
      <header className="flex h-15 shrink-0 items-center gap-1 border-b border-line pr-3 pl-5 max-md:pl-2">
        <IconButton icon="menu" label="Canales" className="md:hidden" onClick={() => set({ menu: true })} />
        <h2 className="flex-1 text-lg font-bold">Mensajes</h2>
        <IconButton icon="news" label="Avisar" className="md:hidden" onClick={() => edit({ kind: 'ask' })} />
        <IconButton icon="plus" label="Nuevo grupo" title="Crear un grupo" onClick={() => edit({ kind: 'new-group' })} />
      </header>
      {!conversations.length && <div className="grid justify-items-start gap-3 p-5 text-dim">
        <p>Aún no tienes conversaciones. Abre el perfil de alguien para escribirle, o crea un grupo.</p>
        <Button size="sm" onClick={() => edit({ kind: 'new-group' })}>Crear un grupo</Button>
      </div>}
      <ul className="min-h-0 flex-1 overflow-y-auto p-2">{conversations.map((c) => {
        const here = current === c.id, n = unread[c.id]
        return (
          <li key={c.id}><button data-slot="button" type="button" onClick={() => open(c)} aria-current={here ? 'page' : undefined}
            className={cn('flex min-h-14 w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-hover', here && 'bg-raised hover:bg-raised')}>
            <span className="face">{c.group ? <GroupFace /> : <Avatar id={c.peer!} name={c.name} online={online.has(c.peer!)} />}<TypingDots who={writing[c.id]} /></span>
            <span className="min-w-0 flex-1">
              <strong className={cn('block truncate font-semibold', n?.count && 'font-bold')}>{c.name}</strong>
              <small className="block truncate text-sm">{c.group ? `${c.group.people.length + 1} ${c.group.people.length ? 'personas' : 'persona'}` : about(c.peer)}</small>
            </span>
            <Badge unread={n} />
          </button></li>
        )
      })}</ul>
    </section>
  )
}
