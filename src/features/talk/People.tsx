// «Personas»: with whom you can talk now.
import { useContext } from 'react'
import type { Member } from '../../../shared/schema.ts'
import { ShowProfile, stateText } from '../../lib/people.ts'
import { edit, messageTo } from '../../store/actions.ts'
import { useSelf } from '../../store/selectors.ts'
import { set, usePick } from '../../store/store.ts'
import { talkTo, whereOf } from '../../store/talk.ts'
import type { Where } from '../../store/where.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { Button, IconButton } from '../../ui/Button.tsx'
import { Icon } from '../../ui/Icon.tsx'
import { Hint } from '../../ui/Text.tsx'

const GROUPS: { title: string; is: Where[] }[] = [
  { title: 'Disponibles', is: ['free'] }, { title: 'En una sala o llamada', is: ['here', 'room', 'door', 'talking'] },
  { title: 'Sin interrumpir', is: ['quiet'] }, { title: 'Fuera', is: ['away'] },
]

export function People() {
  const { members, channels, presence, callId, connected } = usePick('members', 'channels', 'presence', 'callId', 'connected'), self = useSelf()
  const show = useContext(ShowProfile)
  const people = members.filter((m) => m.id !== self.id).sort((a, b) => a.name.localeCompare(b.name)).map((m) => ({ m, where: whereOf({ members, channels, presence, callId }, m.id) }))
  const everyone = channels.find((c) => c.type === 'text' && !c.direct && !c.private && c.manage)
  const doing = (m: Member, where: Where) => {
    const room = channels.find((c) => c.id === presence.voice[m.id])
    const place = where === 'quiet' || where === 'away' ? '' : room ? room.direct ? 'En llamada' : `En ${room.name}` : where === 'door' ? 'En una sala privada' : where === 'talking' ? 'En llamada' : ''
    return [place || (presence.online.includes(m.id) ? stateText(m) : 'Sin conexión'), m.status].filter(Boolean).join(' · ')
  }
  return <>
    <header className="flex h-15 shrink-0 items-center gap-1.5 border-b border-line pr-3 pl-5 max-md:pl-2">
      <IconButton icon="menu" label="Canales" className="md:hidden" onClick={() => set({ menu: true })} />
      <h2 className="min-w-0 flex-1 truncate text-lg font-bold">Personas</h2>
      {!connected && <span className="text-sm font-semibold text-live" role="status">Reconectando…</span>}
      <IconButton icon="news" label="Avisar" className="md:hidden" onClick={() => edit({ kind: 'ask' })} />
      {everyone && !!people.length && <Button size="sm" onClick={() => edit({ kind: 'ask', what: 'meeting' })}><Icon name="phone" size={16} />Llamar a todos</Button>}
    </header>
    <div className="min-h-0 flex-1 overflow-y-auto"><div className="mx-auto grid max-w-190 gap-8 px-5 py-7 max-md:px-4 max-md:py-5">
      {!people.length && <Hint>Aún no hay nadie más en el equipo.</Hint>}
      {GROUPS.map(({ title, is }) => {
        const list = people.filter((p) => is.includes(p.where))
        return !!list.length && <section key={title} aria-label={title}>
          <h3 className="border-b border-line pb-2.5 text-lg font-bold">{title} <span className="text-sm font-semibold text-dim">{list.length}</span></h3>
          <ul>{list.map(({ m, where }) => (
            <li key={m.id} className="flex min-h-15 flex-wrap items-center gap-x-2 gap-y-1 border-b border-line py-2 last:border-0">
              <button data-slot="button" type="button" className="flex min-h-11 min-w-0 flex-[1_1_180px] items-center gap-3 rounded-md text-left" aria-label={`Ver perfil de ${m.name}`} onClick={() => show(m.id)}>
                <Avatar id={m.id} name={m.name} online={presence.online.includes(m.id)} />
                <span className="min-w-0 leading-tight wrap-anywhere"><strong className="block font-semibold">{m.name}</strong><span className="text-sm text-dim">{doing(m, where)}</span></span>
              </button>
              <span className="flex gap-2"><Button size="sm" aria-label={`Mensaje a ${m.name}`} onClick={() => messageTo(m)}>Mensaje</Button>
                <Button size="sm" look={where === 'free' ? 'primary' : 'soft'} aria-label={where === 'away' || where === 'quiet' ? `Dejar aviso a ${m.name}` : `Hablar con ${m.name}`} onClick={() => talkTo(m.id)}>{where === 'away' || where === 'quiet' ? 'Dejar aviso' : 'Hablar'}</Button></span>
            </li>
          ))}</ul>
        </section>
      })}
    </div></div>
  </>
}
