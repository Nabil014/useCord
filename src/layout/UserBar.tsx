// You, at the bottom of the left side: your state, and how you enter a call or your microphone while you are in one.
import { AVAILABILITY } from '../../shared/schema.ts'
import { edit } from '../store/actions.ts'
import { callOf, useSelf } from '../store/selectors.ts'
import { set, useApp, usePick } from '../store/store.ts'
import { Avatar } from '../ui/Avatar.tsx'
import { Icon } from '../ui/Icon.tsx'

const setVoiceSlot = (voiceSlot: HTMLElement | null) => set({ voiceSlot })

export function UserBar() {
  const { connected, callId, entry } = usePick('connected', 'callId', 'entry')
  const call = useApp(callOf), user = useSelf()
  const micOff = entry.muted || entry.deaf
  const state = !connected ? 'Sin conexión'
    : call ? (call.direct ? `En llamada con ${call.name}` : `En ${call.name}`)
      : user.status || (user.availability === 'available' ? 'En línea' : AVAILABILITY[user.availability])
  return (
    <footer>
      <button className="me" aria-label="Mi perfil" title={user.name} onClick={() => edit({ kind: 'profile' })}>
        <Avatar id={user.id} name={user.name} online={connected} />
        <span><strong>{user.name}</strong><small className="state">{state}</small>
          <small className="handle" aria-hidden="true">@{user.name}</small></span>
      </button>
      <span className="voice" ref={setVoiceSlot} />
      {!callId && <>
        <button className="icon" aria-pressed={micOff} title="Entrar con el micrófono silenciado" aria-label="Entrar con el micrófono silenciado"
          onClick={() => set({ entry: { muted: !micOff, deaf: false } })}>
          <Icon name={micOff ? 'micOff' : 'mic'} />
        </button>
        <button className="icon" aria-pressed={entry.deaf} title="Entrar ensordecido" aria-label="Entrar ensordecido"
          onClick={() => set({ entry: { ...entry, deaf: !entry.deaf } })}>
          <Icon name={entry.deaf ? 'deaf' : 'headphones'} />
        </button>
      </>}
      <button className="icon" aria-label="Mi cuenta" title="Ajustes" onClick={() => edit({ kind: 'account' })}><Icon name="settings" /></button>
    </footer>
  )
}
