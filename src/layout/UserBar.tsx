// You, at the bottom of the menu: your state, and how you enter a call or your microphone while you are in one.
import { stateText } from '../lib/people.ts'
import { edit } from '../store/actions.ts'
import { callOf, useSelf } from '../store/selectors.ts'
import { set, useApp, usePick } from '../store/store.ts'
import { Avatar } from '../ui/Avatar.tsx'
import { IconButton } from '../ui/Button.tsx'

const setVoiceSlot = (voiceSlot: HTMLElement | null) => set({ voiceSlot })
const off = 'aria-pressed:bg-red/25 aria-pressed:text-bad'

export function UserBar() {
  const { connected, callId, entry } = usePick('connected', 'callId', 'entry')
  const call = useApp(callOf), user = useSelf()
  const micOff = entry.muted || entry.deaf
  const state = !connected ? 'Sin conexión'
    : call ? (call.direct ? `En llamada con ${call.name}` : `En ${call.name}`)
      : user.focus ? stateText(user) : user.status || stateText(user)
  return (
    <footer className="m-2 flex shrink-0 items-center gap-0.5 rounded-lg bg-raised p-1.5 pl-2 pointer-coarse:flex-wrap pointer-coarse:justify-between">
      <button data-slot="button" type="button" className="me group flex min-w-0 flex-1 items-center gap-2.5 rounded-md text-left pointer-coarse:min-h-11 pointer-coarse:basis-full" aria-label="Mi perfil" title={user.name} onClick={() => edit({ kind: 'profile' })}>
        <Avatar id={user.id} name={user.name} online={connected} />
        <span className="min-w-0 flex-1 leading-tight">
          <strong className="block truncate text-sm font-semibold">{user.name}</strong>
          <small className="state block truncate group-hover:hidden">{state}</small>
          <small className="hidden truncate group-hover:block" aria-hidden="true">@{user.name}</small>
        </span>
      </button>
      <span className="voice contents" ref={setVoiceSlot} />
      {!callId && <>
        <IconButton icon={micOff ? 'micOff' : 'mic'} label="Entrar con el micrófono silenciado" aria-pressed={micOff} className={off + ' hover:bg-high size-8'} size={18}
          onClick={() => set({ entry: { muted: !micOff, deaf: false } })} />
        <IconButton icon={entry.deaf ? 'deaf' : 'headphones'} label="Entrar ensordecido" aria-pressed={entry.deaf} className={off + ' hover:bg-high size-8'} size={18}
          onClick={() => set({ entry: { ...entry, deaf: !entry.deaf } })} />
      </>}
      <IconButton icon="settings" label="Mi cuenta" title="Ajustes" className="size-8 hover:bg-high" size={18} onClick={() => edit({ kind: 'account' })} />
    </footer>
  )
}
