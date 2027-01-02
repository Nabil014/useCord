// The menu: the team, what is yours, its channels and rooms, the call you are in, and you at the bottom.
// On a phone it is a drawer over the page. It is never unmounted: the call puts its controls in it.
import { ChannelList } from '../features/channels/index.ts'
import type { Push } from '../features/push/index.ts'
import { ServerBanner } from '../features/server/index.ts'
import { api } from '../lib/api.ts'
import { attempt, edit, look, showChat, toggleMute } from '../store/actions.ts'
import { channelOf, themeNow, useLed, useSelf } from '../store/selectors.ts'
import { set, useApp, usePick } from '../store/store.ts'
import { cn } from '../ui/cn.ts'
import { Icon } from '../ui/Icon.tsx'
import { Ask } from './Ask.tsx'
import { DayLink } from './DayLink.tsx'
import { MessagesLink } from './MessagesLink.tsx'
import { TeamMenu } from './TeamMenu.tsx'
import { UserBar } from './UserBar.tsx'

const setPanelSlot = (panelSlot: HTMLElement | null) => set({ panelSlot })

/** `writing` says who is writing in each chat that isn't on screen. */
export function SidePanel({ writing, push }: { writing: Record<string, string>; push: Push }) {
  const { channels, categories, members, unread, muted, presence, since, callId, talking, menu } =
    usePick('channels', 'categories', 'members', 'unread', 'muted', 'presence', 'since', 'callId', 'talking', 'menu')
  const theme = useApp(themeNow), current = useApp(channelOf)?.id, self = useSelf(), led = useLed()
  return <>
    {menu && <div className="fixed inset-0 z-20 bg-black/55 md:hidden" onClick={() => set({ menu: false })} />}
    <nav aria-label="Canales" className={cn('flex min-h-0 flex-col pb-[env(safe-area-inset-bottom)]',
      'max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-30 max-md:w-[min(320px,88vw)] max-md:bg-side max-md:shadow-pop max-md:transition-[translate,visibility] max-md:duration-200 max-md:ease-out motion-reduce:transition-none',
      !menu && 'max-md:invisible max-md:-translate-x-full')}>
      <ServerBanner theme={theme} />
      <TeamMenu />
      <Ask />
      <button data-slot="button" type="button" onClick={() => set({ searching: true, menu: false })}
        className="mx-3 mb-2 flex min-h-9 shrink-0 items-center gap-2.5 rounded-md bg-raised px-3 text-left text-dim transition-colors hover:bg-high hover:text-ink pointer-coarse:min-h-11">
        <Icon name="search" size={16} />Buscar
      </button>
      <DayLink />
      <MessagesLink writing={writing} />
      <div className="mt-2 min-h-0 flex-1 overflow-y-auto border-t border-line px-2 pb-3 [scrollbar-color:var(--high)_transparent] [scrollbar-width:thin]">
        <ChannelList categories={categories} channels={channels.filter((c) => !c.direct)} admin={!!self.admin} leader={!!led.length} current={current} callId={callId}
          unread={unread} writing={writing} silenced={muted} onMute={toggleMute} inside={(id) => members.filter((m) => presence.voice[m.id] === id)}
          live={talking} muted={presence.muted} deaf={presence.deaf} cameras={presence.cameras} topics={presence.topics} since={since}
          onTopic={(channel) => edit({ kind: 'topic', channel })} onOpen={look} onChat={showChat}
          onLayout={(layout) => attempt(() => api('/layout', { method: 'PUT', body: layout }))}
          onEdit={(channel) => edit({ kind: 'channel', channel, categoryId: channel.categoryId })}
          onAdd={(type, categoryId) => edit({ kind: 'channel', categoryId, type })}
          onEditCategory={(category) => edit({ kind: 'category', category })} />
        {push.state === 'off' && !push.asked && <button data-slot="button" type="button" onClick={() => attempt(push.enable)}
          className="mt-3 flex min-h-9 w-full items-center gap-2.5 rounded-md px-2 text-left font-medium text-dim hover:bg-raised hover:text-ink pointer-coarse:min-h-11"><Icon name="bell" size={18} />Activar avisos</button>}
      </div>
      <div ref={setPanelSlot} />
      <UserBar />
    </nav>
  </>
}
