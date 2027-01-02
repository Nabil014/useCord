// You, at the bottom of the menu: your state and your settings.
import { stateText } from '../lib/people.ts'
import { edit } from '../store/actions.ts'
import { callOf, useSelf } from '../store/selectors.ts'
import { useApp } from '../store/store.ts'
import { Avatar } from '../ui/Avatar.tsx'
import { IconButton } from '../ui/Button.tsx'

export function UserBar() {
  const connected = useApp((s) => s.connected)
  const call = useApp(callOf), user = useSelf()
  const state = !connected ? 'Sin conexión'
    : call ? (call.direct ? `En llamada con ${call.name}` : `En ${call.name}`)
      : user.focus ? stateText(user) : user.status || stateText(user)
  return (
    <footer className="m-2 flex shrink-0 items-center gap-0.5 rounded-lg bg-raised p-1.5 pl-2">
      <button data-slot="button" type="button" className="me group flex min-w-0 flex-1 items-center gap-2.5 rounded-md text-left pointer-coarse:min-h-11" aria-label="Mi perfil" title={user.name} onClick={() => edit({ kind: 'profile' })}>
        <Avatar id={user.id} name={user.name} online={connected} />
        <span className="min-w-0 flex-1 leading-tight">
          <strong className="block truncate text-sm font-semibold">{user.name}</strong>
          <small className="state block truncate group-hover:hidden">{state}</small>
          <small className="hidden truncate group-hover:block" aria-hidden="true">@{user.name}</small>
        </span>
      </button>
      <IconButton icon="settings" label="Mi cuenta" title="Ajustes" className="hover:bg-high" size={18} onClick={() => edit({ kind: 'account' })} />
    </footer>
  )
}
