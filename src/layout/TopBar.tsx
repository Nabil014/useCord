// Over the conversation: which one it is, and what you can open beside it.
import { GroupFace } from '../features/groups/index.ts'
import { startCall, toggleBoard, togglePeople, toggleRoomChat } from '../store/actions.ts'
import { channelOf, isBoardOpen, isRoomChatOpen, useOnline } from '../store/selectors.ts'
import { set, useApp, usePick } from '../store/store.ts'
import { Avatar } from '../ui/Avatar.tsx'
import { Icon } from '../ui/Icon.tsx'

export function TopBar() {
  const { menu, connected, unread, callId, people } = usePick('menu', 'connected', 'unread', 'callId', 'people')
  const channel = useApp(channelOf), boardOpen = useApp(isBoardOpen), chatOpen = useApp(isRoomChatOpen), online = useOnline()
  const kind = channel?.type ?? 'text'
  return (
    <div className="top">
      <button className="square menu" aria-label="Canales" onClick={() => set({ menu: !menu })} aria-expanded={menu}><Icon name={menu ? 'close' : 'menu'} /></button>
      {channel?.group ? <GroupFace /> : channel?.direct ? <Avatar id={channel.peer!} name={channel.name} online={online.has(channel.peer!)} />
        : channel && <Icon name={channel.private ? 'lock' : channel.type === 'text' ? 'hash' : 'voice'} size={22} />}
      <h2>{channel?.name ?? 'Sin canales'}</h2>
      {!connected && <span className="status" role="status">Reconectando…</span>}
      {channel?.type === 'voice' && <button className="square room-chat" aria-label="Chat de la sala" title="Chat de la sala" aria-pressed={chatOpen}
        onClick={() => toggleRoomChat(channel, chatOpen)}>
        <Icon name="chat" />{!!unread[channel.id]?.count && <b className="badge">{unread[channel.id]!.count}</b>}
      </button>}
      {channel && <button className="square" aria-label="Pizarra" title="Pizarra" aria-pressed={boardOpen} onClick={() => toggleBoard(channel)}><Icon name="draw" /></button>}
      {!!channel?.peer && callId !== channel.id && <button className="square" aria-label="Llamar" title="Llamar" onClick={() => startCall(channel)}><Icon name="phone" /></button>}
      <button className="square" aria-label="Miembros" title="Miembros" aria-expanded={people[kind]} onClick={() => togglePeople(kind)}><Icon name="users" /></button>
      <button className="find" aria-label="Buscar" title="Buscar mensajes" onClick={() => set({ searching: true })}><span>Buscar</span><Icon name="search" size={16} /></button>
    </div>
  )
}
