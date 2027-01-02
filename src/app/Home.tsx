// The app once you are in: the left side, what you are looking at, the people, and what opens over them.
import { useMemo } from 'react'
import { CallAllRinging, IncomingCall } from '../features/call/index.ts'
import { typingText, useTypists } from '../features/chat/index.ts'
import { usePush } from '../features/push/index.ts'
import { Search } from '../features/search/index.ts'
import { useTheme } from '../features/server/index.ts'
import { PeoplePanel } from '../layout/PeoplePanel.tsx'
import { DirectList } from '../layout/DirectList.tsx'
import { SidePanel } from '../layout/SidePanel.tsx'
import { Toasts } from '../ui/Toasts.tsx'
import { assignPeople, ShowProfile } from '../lib/people.ts'
import { dropCall, edit, jumpTo, open, startCall } from '../store/actions.ts'
import { channelOf, isDay, isQuiet, readingOf, ringingOf, themeNow } from '../store/selectors.ts'
import { get, set, useApp, usePick } from '../store/store.ts'
import { subscribe, useConnection } from './connection.ts'
import { Content } from './Content.tsx'
import { Dialogs } from './Dialogs.tsx'
import { useAppEffects } from './effects.ts'

const showProfile = (id: string) => edit(id === get().account.id ? { kind: 'profile' } : { kind: 'person', id })

export function Home({ onSignedOut }: { onSignedOut: () => void }) {
  const { account, members, channels, people, searching, view, calls } = usePick('account', 'members', 'channels', 'people', 'searching', 'view', 'calls')
  // Before anything is drawn. Everything below is drawn again with it when a photo or a name changes.
  useMemo(() => assignPeople(members), [members])
  useTheme(useApp(themeNow))
  useConnection(onSignedOut)
  useAppEffects()
  const push = usePush(account.id)
  const day = useApp(isDay)
  const kind = useApp(channelOf)?.type ?? 'text', reading = useApp(readingOf)
  const ringing = useApp(ringingOf), quiet = useApp(isQuiet)

  const typists = useTypists(subscribe)
  // What the side panel says about the chats that aren't on screen; the open one says it over its own box.
  const writing: Record<string, string> = {}
  for (const [id, who] of Object.entries(typists)) {
    const text = typingText(who.map((u) => members.find((m) => m.id === u)?.name ?? '').filter(Boolean))
    if (text && id !== reading) writing[id] = text
  }

  return (
    <ShowProfile value={showProfile}>
      <div className="on-shell grid h-dvh bg-side md:grid-cols-[272px_minmax(0,1fr)]">
        <a className="fixed -top-15 left-3 z-20 rounded-lg bg-accent px-4 py-2.5 font-bold text-on-accent focus:top-3" href="#content" onClick={(e) => { e.preventDefault(); document.getElementById('content')!.focus() }}>Saltar al contenido</a>
        <SidePanel writing={writing} push={push} />
        <div className="on-page relative flex min-h-0 min-w-0 overflow-hidden bg-surface md:my-2 md:mr-2 md:rounded-xl">
          {view === 'direct' && <DirectList writing={writing} />}
          <Content typists={typists} />
          {!day && people[kind] && <PeoplePanel />}
        </div>
        {ringing && <IncomingCall silent={quiet} from={ringing} onAnswer={() => startCall(ringing)} onIgnore={() => set((s) => ({ ignored: [...s.ignored, ringing.id] }))} />}
        {!ringing && calls[0] && <CallAllRinging key={calls[0].message.id} {...calls[0]} onIgnore={() => dropCall(calls[0]!.message.id)}
          onJoin={() => { const { message } = calls[0]!, room = channels.find((c) => c.id === message.callId); dropCall(message.id); if (room) open(room) }} />}
        {searching && <Search channels={channels} onClose={() => set({ searching: false })} onPick={(m) => jumpTo(m.channelId, m.id)} />}
        <Dialogs push={push} onSignedOut={onSignedOut} />
      </div>
      {/* Outside the grid: inside, it would take a row of it. */}
      <Toasts />
    </ShowProfile>
  )
}
