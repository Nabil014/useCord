// The right side: the whole team, or who is in the group on screen, with what you can manage of them.
import { Members } from '../features/people/index.ts'
import { createInvite, edit, leaveGroup, messageTo, removeMember, setNotice } from '../store/actions.ts'
import { channelOf, useLed, useOnline, useSelf } from '../store/selectors.ts'
import { set, useApp, usePick } from '../store/store.ts'
import { Button } from '../ui/Button.tsx'
import { box } from '../ui/Field.tsx'
import { Hint } from '../ui/Text.tsx'

function Invitation({ link }: { link: string }) {
  const name = useApp((s) => s.server.name)
  return (
    <div data-slot="invite" className="mt-2.5 grid gap-2.5 rounded-xl bg-raised p-3.5">
      <div><strong className="font-semibold wrap-anywhere">Entra a {name}</strong><Hint>Sirve para 25 personas durante 7 días.</Hint></div>
      <input data-slot="input" readOnly value={link} className={box} aria-label="Enlace de invitación" onFocus={(e) => e.target.select()} />
      <Button size="sm" look="primary" onClick={() => navigator.clipboard.writeText(link).then(() => set({ invite: null }), () => setNotice('Copia el enlace a mano.'))}>Copiar enlace</Button>
    </div>
  )
}

export function PeoplePanel() {
  const { members, roles, positions, channels, presence, invite } = usePick('members', 'roles', 'positions', 'channels', 'presence', 'invite')
  const channel = useApp(channelOf), self = useSelf(), led = useLed(), online = useOnline()
  const group = channel?.group, admin = !group && !!self.admin
  return (
    <aside aria-label="Miembros" className="w-66 shrink-0 overflow-y-auto border-l border-line bg-surface px-2 py-2.5 [scrollbar-color:var(--high)_transparent] [scrollbar-width:thin] max-xl:absolute max-xl:top-15 max-xl:right-0 max-xl:bottom-0 max-xl:z-10 max-xl:shadow-pop max-md:w-full max-md:border-0">
      {group && <div className="flex gap-1.5">
        <Button size="sm" className="flex-1 px-1" onClick={() => edit({ kind: 'add-people', id: channel.id })}>Añadir</Button>
        <Button size="sm" className="flex-1 px-1" onClick={() => edit({ kind: 'group', id: channel.id })}>Editar</Button>
        <Button size="sm" className="flex-1 px-1" onClick={() => leaveGroup(channel)}>Salir</Button>
      </div>}
      {admin && <div className="flex gap-1.5">
        <Button size="sm" className="flex-1 px-1" onClick={createInvite}>Invitar</Button>
        <Button size="sm" className="flex-1 px-1" onClick={() => edit({ kind: 'teams' })}>Equipos</Button>
        <Button size="sm" className="flex-1 px-1" onClick={() => edit({ kind: 'log' })}>Registro</Button>
      </div>}
      {!group && invite && <Invitation link={invite} />}
      <Members members={group ? members.filter((m) => m.id === self.id || group.people.includes(m.id)) : members} roles={group ? [] : roles}
        channels={channels} online={online} voice={presence.voice} self={self.id} admin={admin} positions={positions} leader={!group && !!led.length}
        onMessage={(m) => messageTo(m)} onManage={(member) => edit({ kind: 'member', member })} onRemove={removeMember} />
    </aside>
  )
}
