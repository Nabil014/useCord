// Over the page: what is on screen, and what you can open beside it. In a room it fades out with the controls.
import { GroupFace } from '../features/groups/index.ts'
import { edit, showMessages, toggleBoard, togglePeople, toggleRoomChat } from '../store/actions.ts'
import { channelOf, isBoardOpen, isRoomChatOpen, useOnline } from '../store/selectors.ts'
import { set, useApp, usePick } from '../store/store.ts'
import { talkTo } from '../store/talk.ts'
import { Avatar } from '../ui/Avatar.tsx'
import { Badge } from '../ui/Badge.tsx'
import { Button, IconButton } from '../ui/Button.tsx'
import { cn } from '../ui/cn.ts'
import { Icon } from '../ui/Icon.tsx'

export function TopBar() {
  const { menu, connected, unread, callId, people } = usePick('menu', 'connected', 'unread', 'callId', 'people')
  const channel = useApp(channelOf), boardOpen = useApp(isBoardOpen), chatOpen = useApp(isRoomChatOpen), online = useOnline()
  const kind = channel?.type ?? 'text'
  return (
    <div className="top flex h-15 shrink-0 items-center gap-1.5 border-b border-line pr-3 pl-5 max-md:gap-0 max-md:px-2">
      {!!channel?.direct && <IconButton icon="left" label="Volver a mensajes" className="md:hidden" onClick={showMessages} />}
      <IconButton icon="menu" label="Canales" aria-expanded={menu} className="md:hidden" onClick={() => set({ menu: !menu })} />
      <span className={cn('small-face max-md:ml-1', !channel?.direct && 'max-sm:hidden')}>{channel?.group ? <GroupFace /> : channel?.direct ? <Avatar id={channel.peer!} name={channel.name} online={online.has(channel.peer!)} />
        : channel && <Icon name={channel.private ? 'lock' : channel.mode === 'announce' ? 'news' : channel.type === 'text' ? 'hash' : 'voice'} className="text-dim" />}</span>
      <div className="ml-1 min-w-0 flex-1 leading-tight">
        <h2 className="truncate text-lg leading-tight font-bold">{channel?.name ?? 'Sin canales'}</h2>
        {channel?.purpose && <p className="truncate text-sm text-dim" title={channel.purpose}>{channel.purpose}</p>}
      </div>
      {!connected && <span className="text-sm font-semibold text-live" role="status">Reconectando…</span>}
      {/* In a private chat, «Hablar» already takes what you need to that person. */}
      {!channel?.peer && <IconButton icon="news" label="Avisar" className="md:hidden" onClick={() => edit({ kind: 'ask' })} />}
      {channel?.type === 'voice' && !channel.guest && <IconButton icon="chat" label="Chat de la sala" aria-pressed={chatOpen} onClick={() => toggleRoomChat(channel, chatOpen)}>
        <Badge unread={unread[channel.id]} className="absolute -top-0.5 -right-0.5" />
      </IconButton>}
      {channel && !channel.guest && <IconButton icon="draw" label="Pizarra" aria-pressed={boardOpen} onClick={() => toggleBoard(channel)} />}
      <IconButton icon="users" label="Miembros" aria-expanded={people[kind]} onClick={() => togglePeople(kind)} />
      {!!channel?.peer && callId !== channel.id && <>
        <Button look="primary" size="sm" className="ml-1 max-md:hidden" onClick={() => talkTo(channel.peer!)}><Icon name="phone" size={16} />Hablar</Button>
        <IconButton icon="phone" label="Hablar" className="md:hidden" onClick={() => talkTo(channel.peer!)} />
      </>}
    </div>
  )
}
