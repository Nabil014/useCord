// The team's name and photo. For whoever can change something, also the menu to do it.
import { edit, openTemporaryRoom } from '../store/actions.ts'
import { useLed, useSelf } from '../store/selectors.ts'
import { set, useApp } from '../store/store.ts'
import { IconButton } from '../ui/Button.tsx'
import { Mark } from '../ui/Icon.tsx'
import { Menu, MenuItem, MenuSeparator } from '../ui/Menu.tsx'

export function TeamMenu() {
  const server = useApp((s) => s.server), admin = !!useSelf().admin, led = useLed()
  const button = <IconButton icon="down" label="Opciones del equipo" />
  return (
    <header className="flex shrink-0 items-center gap-2.5 px-3 pt-3.5 pb-2.5">
      {server.avatar
        ? <img data-slot="server-photo" src={`/api/server/avatar?v=${server.avatar}`} alt="" className="size-8 rounded-md object-cover" />
        : <span className="grid size-8 shrink-0 place-items-center rounded-md bg-accent text-on-accent"><Mark size={19} /></span>}
      <h1 className="flex-1 truncate text-lg font-bold">{server.name}</h1>
      {admin ? <Menu trigger={button} align="end">
        <MenuItem icon="hash" onClick={() => edit({ kind: 'channel', categoryId: null })}>Crear canal</MenuItem>
        <MenuItem icon="addVoice" onClick={() => edit({ kind: 'channel', categoryId: null, type: 'voice' })}>Crear sala</MenuItem>
        <MenuItem icon="clock" onClick={openTemporaryRoom}>Abrir sala temporal</MenuItem>
        <MenuItem icon="folder" onClick={() => edit({ kind: 'category' })}>Crear categoría</MenuItem>
        <MenuSeparator />
        <MenuItem icon="users" onClick={() => edit({ kind: 'teams' })}>Equipos</MenuItem>
        <MenuItem icon="file" onClick={() => edit({ kind: 'log' })}>Registro</MenuItem>
        <MenuItem icon="settings" onClick={() => edit({ kind: 'server' })}>Editar servidor</MenuItem>
      </Menu> : !!led.length && <Menu trigger={button} align="end">
        <MenuItem icon="plus" onClick={() => edit({ kind: 'channel', categoryId: null })}>Crear canal de equipo</MenuItem>
      </Menu>}
      <IconButton icon="close" label="Cerrar menú" className="md:hidden" onClick={() => set({ menu: false })} />
    </header>
  )
}
