// The left side: the bar with the conversations waiting, the channels or private messages, and you at the bottom.
import type { Push } from '../features/push/index.ts'
import { Rail } from './Rail.tsx'
import { ChannelList } from '../features/channels/index.ts'
import { ServerBanner } from '../features/server/index.ts'
import { api } from '../lib/api.ts'
import { attempt, edit, open, openTemporaryRoom, showChat, toggleMute } from '../store/actions.ts'
import { channelOf, themeNow, useLed, useSelf } from '../store/selectors.ts'
import { set, useApp, usePick, type View } from '../store/store.ts'
import { Icon } from '../ui/Icon.tsx'
import { DirectList } from './DirectList.tsx'
import { UserBar } from './UserBar.tsx'

const setView = (view: View) => set({ view })
const setPanelSlot = (panelSlot: HTMLElement | null) => set({ panelSlot })

function PanelTop() {
  const { view, server } = usePick('view', 'server')
  const admin = !!useSelf().admin, led = useLed()
  return (
    <header className="side-top"><h1>{view === 'team' ? server.name : 'Mensajes privados'}</h1>
      {view === 'direct' && <button className="icon" aria-label="Nuevo grupo" title="Crear un grupo" onClick={() => edit({ kind: 'new-group' })}><Icon name="plus" /></button>}
      {view === 'team' && <>
        {admin && <button className="icon" aria-label="Editar servidor" title="Editar servidor" onClick={() => edit({ kind: 'server' })}><Icon name="edit" /></button>}
        {admin && <button className="icon" aria-label="Categoría" title="Crear categoría" onClick={() => edit({ kind: 'category' })}><Icon name="folder" /></button>}
        {!admin && !!led.length && <button className="icon" aria-label="Canal de equipo" title="Crear canal de equipo" onClick={() => edit({ kind: 'channel', categoryId: null })}><Icon name="plus" /></button>}
        {admin && <button className="icon" aria-label="Sala temporal" title="Abrir una sala temporal" onClick={openTemporaryRoom}><Icon name="addVoice" /></button>}
      </>}
    </header>
  )
}

/** `writing` says who is writing in each chat that isn't on screen. */
export function SidePanel({ writing, push }: { writing: Record<string, string>; push: Push }) {
  const { view, server, channels, categories, members, unread, muted, presence, since, callId, talking } =
    usePick('view', 'server', 'channels', 'categories', 'members', 'unread', 'muted', 'presence', 'since', 'callId', 'talking')
  const theme = useApp(themeNow), current = useApp(channelOf)?.id, self = useSelf()
  const shared = channels.filter((c) => !c.direct), direct = channels.filter((c) => c.direct)
  return (
    <nav aria-label="Canales">
      <Rail server={server} view={view} direct={direct} unread={unread} writing={writing} inVoice={shared.some((c) => c.id === callId)} onView={setView} onOpen={open} />
      <div className="side">
        {view === 'team' && <ServerBanner theme={theme} />}
        <PanelTop />
        <div className="scroll">
          {view === 'team'
            ? <ChannelList categories={categories} channels={shared} admin={!!self.admin} current={current} callId={callId}
              unread={unread} writing={writing} silenced={muted} onMute={toggleMute} inside={(id) => members.filter((m) => presence.voice[m.id] === id)}
              live={talking} muted={presence.muted} deaf={presence.deaf} cameras={presence.cameras} topics={presence.topics} since={since}
              onTopic={(channel) => edit({ kind: 'topic', channel })} onOpen={open} onChat={showChat}
              onLayout={(layout) => attempt(() => api('/layout', { method: 'PUT', body: layout }))}
              onEdit={(channel) => edit({ kind: 'channel', channel, categoryId: channel.categoryId })}
              onAdd={(categoryId) => edit({ kind: 'channel', categoryId })}
              onEditCategory={(category) => edit({ kind: 'category', category })} />
            : <DirectList conversations={direct} writing={writing} />}
          {push.state === 'off' && !push.asked && <button className="link" onClick={() => attempt(push.enable)}>Activar avisos</button>}
        </div>
        <div ref={setPanelSlot} />
        <UserBar />
      </div>
    </nav>
  )
}
