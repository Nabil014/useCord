// The middle of the page: the whiteboard, the conversation and the call, which goes on while you look at anything else.
import { Suspense } from 'react'
import { Board } from '../features/board/index.tsx'
import { Call } from '../features/call/index.ts'
import { Chat } from '../features/chat/index.ts'
import { narrow } from '../lib/screen.ts'
import { Day } from '../features/day/index.ts'
import { TopBar } from '../layout/TopBar.tsx'
import { awaitTranscript, edit, leaveCall, messageTo, open, setNotice, showCall, startCall } from '../store/actions.ts'
import { callOf, channelOf, isBoardOpen, isCalling, isDay, isRoomChatOpen, readingOf, useSelf } from '../store/selectors.ts'
import { get, set, useApp, usePick, type AppState } from '../store/store.ts'
import { cn } from '../ui/cn.ts'
import { Button } from '../ui/Button.tsx'
import { Icon } from '../ui/Icon.tsx'
import { Notice } from '../ui/Notice.tsx'
import { Empty } from '../ui/Text.tsx'
import { subscribe, tell } from './connection.ts'

const onPeople = (talking: AppState['talking']) => set({ talking })
const onMedia = (media: AppState['media']) => set({ media })
const writeTo = (id: string, then = open) => { const m = get().members.find((x) => x.id === id); if (m) messageTo(m, then) }

function CurrentCall({ callId }: { callId: string }) {
  const { channels, members, presence, entry, panelSlot, voiceSlot } = usePick('channels', 'members', 'presence', 'entry', 'panelSlot', 'voiceSlot')
  const call = useApp(callOf), calling = useApp(isCalling), chatOpen = useApp(isRoomChatOpen), self = useSelf()
  return <Call channelId={callId} name={call?.name ?? ''} panel={panelSlot} voice={voiceSlot} visible={calling && !(chatOpen && narrow())} // On a phone the chat takes the screen.
    onShow={showCall} onLeave={leaveCall} user={self} subscribe={subscribe} onPeople={onPeople} entry={entry} onMedia={onMedia}
    transcribing={presence.transcribing[callId]} nameOf={(id) => members.find((m) => m.id === id)?.name ?? 'Alguien'} onTranscriptEnd={awaitTranscript}
    deafened={presence.deaf} moderate={!!call?.manage} onMessage={(id) => writeTo(id)}
    rooms={channels.filter((c) => !c.direct && c.type === 'voice' && c.id !== callId && (self.admin || c.manage))} />
}

export function Content({ typists }: { typists: Record<string, string[]> }) {
  const { channels, members, maxUpload, focus, preparing, callId, notice } = usePick('channels', 'members', 'maxUpload', 'focus', 'preparing', 'callId', 'notice')
  const channel = useApp(channelOf), boardOpen = useApp(isBoardOpen), chatOpen = useApp(isRoomChatOpen), calling = useApp(isCalling)
  const reading = useApp(readingOf), self = useSelf(), choosing = useApp((s) => s.view === 'direct') && !channel, day = useApp(isDay)
  return (
    <main className={cn('flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden outline-0 max-md:pb-[env(safe-area-inset-bottom)]', choosing && 'max-md:hidden',
      calling && channel?.type === 'voice' && 'calling bg-stage', chatOpen && calling && 'with-chat xl:grid xl:grid-cols-[minmax(0,1fr)_340px] xl:grid-rows-[auto_auto_minmax(0,1fr)]')} id="content" tabIndex={-1}>
      {!choosing && !day && <TopBar />}
      {notice && <Notice className="mx-4 mt-2.5" onClose={() => setNotice('')}>{notice}</Notice>}
      {day && <Day subscribe={subscribe} onTalk={(id) => writeTo(id, startCall)} onPerson={(id) => edit({ kind: 'person', id })} />}
      {choosing && <div className="m-auto grid justify-items-center gap-2 p-6 text-center text-dim"><Icon name="chat" size={32} /><p>Elige una conversación para leerla aquí.</p></div>}
      {callId && <CurrentCall key={'call' + callId} callId={callId} />}
      {channel?.type === 'voice' && callId !== channel.id && !boardOpen && (
        // With its chat open, a strip over it.
        <Empty className={chatOpen ? 'm-0 flex shrink-0 items-center justify-center border-b border-line bg-side px-4 py-2.5' : undefined}>
          <p>No estás en esta sala.</p><Button look="primary" size={chatOpen ? 'sm' : 'md'} onClick={() => open(channel)}>Entrar</Button>
        </Empty>
      )}
      {channel && boardOpen && <Suspense fallback={<Empty role="status">Abriendo la pizarra…</Empty>}>
        <Board key={'board' + channel.id} channel={channel} members={members} subscribe={subscribe} tell={tell} />
      </Suspense>}
      {channel && reading && <Chat key={'chat' + channel.id} channel={channel} channels={channels} user={self} members={members} maxUpload={maxUpload} subscribe={subscribe} tell={tell}
        typists={typists[channel.id] ?? []} preparing={preparing === channel.id} focus={focus?.channel === channel.id ? focus.message : undefined} />}
    </main>
  )
}
