// The middle of the page: the whiteboard, the conversation and the call, which goes on while you look at anything else.
import { Suspense } from 'react'
import { Board } from '../features/board/index.tsx'
import { Call, RoomView } from '../features/call/index.ts'
import { Chat } from '../features/chat/index.ts'
import { narrow } from '../lib/screen.ts'
import { Decisions } from '../features/meeting/index.ts'
import { Day } from '../features/day/index.ts'
import { People } from '../features/talk/index.ts'
import { TopBar } from '../layout/TopBar.tsx'
import { awaitTranscript, edit, leaveCall, messageTo, open, setNotice, showCall, toggleBoard } from '../store/actions.ts'
import { callOf, channelOf, isBoardOpen, isCalling, isDay, isRoomChatOpen, readingOf, useSelf } from '../store/selectors.ts'
import { get, set, useApp, usePick, type AppState } from '../store/store.ts'
import { cn } from '../ui/cn.ts'
import { Icon } from '../ui/Icon.tsx'
import { Notice } from '../ui/Notice.tsx'
import { Empty } from '../ui/Text.tsx'
import { subscribe, tell } from './connection.ts'

const nameOf = (id: string) => get().members.find((m) => m.id === id)?.name ?? 'Alguien'
const onPeople = (talking: AppState['talking']) => set({ talking })
const onMedia = (media: AppState['media']) => set({ media })
const writeTo = (id: string) => { const m = get().members.find((x) => x.id === id); if (m) messageTo(m) }

function CurrentCall({ callId }: { callId: string }) {
  const { channels, members, presence, entry, hush, begin, speak, panelSlot, voiceSlot } = usePick('channels', 'members', 'presence', 'entry', 'hush', 'begin', 'speak', 'panelSlot', 'voiceSlot')
  const call = useApp(callOf), calling = useApp(isCalling), chatOpen = useApp(isRoomChatOpen), self = useSelf()
  return <Call channelId={callId} name={call?.name ?? ''} panel={panelSlot} voice={voiceSlot} visible={calling && !(chatOpen && narrow())} // On a phone the chat takes the screen.
    onShow={showCall} onLeave={leaveCall} user={self} subscribe={subscribe} onPeople={onPeople} entry={{ ...entry, muted: entry.muted || hush }} speak={speak} guest={!!call?.guest} direct={!!call?.direct} begin={begin} onBegun={() => set({ begin: null })} onBoard={() => { if (call) { open(call); toggleBoard(call) } }} onMedia={onMedia}
    transcribing={presence.transcribing[callId]} nameOf={(id) => members.find((m) => m.id === id)?.name ?? 'Alguien'} onTranscriptEnd={awaitTranscript}
    deafened={presence.deaf} moderate={!!call?.manage} onMessage={(id) => writeTo(id)}
    rooms={channels.filter((c) => !c.direct && c.type === 'voice' && c.id !== callId && (self.admin || c.manage))} />
}

export function Content({ typists }: { typists: Record<string, string[]> }) {
  const { channels, members, maxUpload, focus, preparing, callId, notice, view, presence, since } = usePick('channels', 'members', 'maxUpload', 'focus', 'preparing', 'callId', 'notice', 'view', 'presence', 'since')
  const channel = useApp(channelOf), boardOpen = useApp(isBoardOpen), chatOpen = useApp(isRoomChatOpen), calling = useApp(isCalling)
  const reading = useApp(readingOf), self = useSelf(), choosing = useApp((s) => s.view === 'direct') && !channel, day = useApp(isDay)
  return (
    <main className={cn('flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden outline-0 max-md:pb-[env(safe-area-inset-bottom)]', choosing && 'max-md:hidden',
      calling && channel?.type === 'voice' && 'calling bg-stage', chatOpen && calling && 'with-chat xl:grid xl:grid-cols-[minmax(0,1fr)_340px] xl:grid-rows-[auto_auto_minmax(0,1fr)]')} id="content" tabIndex={-1}>
      {!choosing && !day && <TopBar />}
      {notice && <Notice className="mx-4 mt-2.5" onClose={() => setNotice('')}>{notice}</Notice>}
      {view === 'people' ? <People /> : view === 'decisions' ? <Decisions subscribe={subscribe} /> : day && <Day subscribe={subscribe} onPerson={(id) => edit({ kind: 'person', id })} />}
      {choosing && <div className="m-auto grid justify-items-center gap-2 p-6 text-center text-dim"><Icon name="chat" size={32} /><p>Elige una conversación para leerla aquí.</p></div>}
      {callId && <CurrentCall key={'call' + callId} callId={callId} />}
      {channel?.type === 'voice' && callId !== channel.id && !boardOpen && (
        <RoomView key={'room' + channel.id} channel={channel} strip={chatOpen} people={members.filter((m) => presence.voice[m.id] === channel.id)} topic={presence.topics[channel.id]} since={since[channel.id]} subscribe={subscribe} nameOf={nameOf} onTemplate={() => edit({ kind: 'template', channel })} onEnter={() => open(channel)} />
      )}
      {channel && boardOpen && <Suspense fallback={<Empty role="status">Abriendo la pizarra…</Empty>}>
        <Board key={'board' + channel.id} channel={channel} members={members} subscribe={subscribe} tell={tell} />
      </Suspense>}
      {channel && reading && <Chat key={'chat' + channel.id} channel={channel} channels={channels} user={self} members={members} maxUpload={maxUpload} subscribe={subscribe} tell={tell}
        typists={typists[channel.id] ?? []} preparing={preparing === channel.id} focus={focus?.channel === channel.id ? focus.message : undefined} />}
    </main>
  )
}
