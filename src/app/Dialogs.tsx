// The dialog that is open, if any. Anyone opens one with `edit({ kind: … })`.
import { AccountDialog } from '../features/account/index.ts'
import { LogDialog, MemberDialog, TeamMemberDialog, TeamsDialog } from '../features/admin/index.ts'
import { CallAllDialog } from '../features/call/index.ts'
import { CategoryDialog, ChannelDialog, moveChannel, TopicDialog } from '../features/channels/index.ts'
import { AskDialog, didToday, ReportDialog, TaskDialog } from '../features/day/index.ts'
import { AddPeopleDialog, GroupDialog, NewGroupDialog } from '../features/groups/index.ts'
import { MemberCard, ProfileDialog, ProfileEditor } from '../features/profile/index.ts'
import { MeetingRecord, TemplateDialog } from '../features/meeting/index.ts'
import type { Push } from '../features/push/index.ts'
import { ServerDialog } from '../features/server/index.ts'
import { TalkDialog } from '../features/talk/index.ts'
import { api } from '../lib/api.ts'
import { teamsOf } from '../lib/teams.ts'
import { addChannel, closeDialog, edit, meet, messageTo, open, openGroup, putRequest } from '../store/actions.ts'
import { themeNow, useLed, useOnline, useSelf } from '../store/selectors.ts'
import { get, set, useApp, usePick, type Editing } from '../store/store.ts'
import { talkTo } from '../store/talk.ts'
import { subscribe } from './connection.ts'

const close = closeDialog
const manages = (id: string | null) => !!get().channels.find((c) => c.id === id)?.manage

/** Someone else's card. */
function Person({ id }: { id: string }) {
  const { members, channels, roles, positions, presence, since, callId } = usePick('members', 'channels', 'roles', 'positions', 'presence', 'since', 'callId')
  const online = useOnline()
  const person = members.find((m) => m.id === id)
  if (!person) return null
  const room = channels.find((c) => c.id === presence.voice[id])
  return <MemberCard key={id} member={person} online={online.has(id)} teams={teamsOf(person, roles, positions)}
    room={room && { name: room.direct ? 'En llamada' : `En ${room.name}`, since: since[room.id],
      onJoin: room.direct || room.id === callId ? undefined : () => { close(); open(room) } }}
    onMessage={() => { set({ editing: null, menu: false }); messageTo(person) }}
    onCall={() => talkTo(id)} onClose={close} />
}

/** Who is in a group, or its name. It closes by itself if you are taken out of it. */
function GroupEditing({ id, adding }: { id: string; adding: boolean }) {
  const { channels, members } = usePick('channels', 'members')
  const self = useSelf(), channel = channels.find((c) => c.id === id), group = channel?.group
  if (!channel || !group) return null
  return adding
    ? <AddPeopleDialog channel={channel} people={members.filter((m) => m.id !== self.id && !group.people.includes(m.id))} onClose={close} />
    : <GroupDialog channel={channel} owner={group.owner === self.id} onClose={close} />
}

function Managing({ id, member }: Extract<Editing, { kind: 'member' }> & { id: string }) {
  const { members, roles, positions } = usePick('members', 'roles', 'positions')
  const self = useSelf(), led = useLed(), now = members.find((m) => m.id === id) ?? member
  return self.admin
    ? <MemberDialog member={now} self={id === self.id} roles={roles} positions={positions} onClose={close} />
    : <TeamMemberDialog member={now} roles={roles.filter((r) => led.includes(r.id))} positions={positions} onClose={close} />
}

export function Dialogs({ push, onSignedOut }: { push: Push; onSignedOut: () => void }) {
  const { editing, server, categories, roles, positions, members, presence, account } =
    usePick('editing', 'server', 'categories', 'roles', 'positions', 'members', 'presence', 'account')
  const theme = useApp(themeNow), self = useSelf(), led = useLed()
  switch (editing?.kind) {
    case 'channel': return <ChannelDialog channel={editing.channel} type={editing.type} categoryId={editing.categoryId} categories={categories} roles={roles} led={self.admin ? undefined : led}
      onMove={(id, categoryId) => api('/layout', { method: 'PUT', body: moveChannel(categories, get().channels.filter((c) => !c.direct), id, categoryId) })} onClose={close} />
    case 'server': return <ServerDialog server={server} theme={theme} onTheme={(trial) => set({ trial })} onSaved={(saved) => set({ server: saved })} onClose={() => set({ trial: undefined, editing: null })} />
    case 'category': return <CategoryDialog category={editing.category} onClose={close} />
    case 'topic': return <TopicDialog room={editing.channel} topic={presence.topics[editing.channel.id] ?? ''} onClose={close} />
    case 'person': return <Person id={editing.id} />
    case 'profile': return <ProfileDialog me={self} teams={teamsOf(self, roles, positions)} onStyle={() => edit({ kind: 'style' })} onSettings={() => edit({ kind: 'account' })} onClose={close} />
    case 'account': return <AccountDialog me={self} push={push} account={account} onStyle={() => edit({ kind: 'style' })} onSignOut={() => api('/logout', { method: 'POST' }).finally(onSignedOut)} onClose={close} />
    case 'style': return <ProfileEditor me={self} teams={teamsOf(self, roles, positions)} onClose={close} />
    case 'log': return <LogDialog onClose={close} />
    case 'ask': return <AskDialog people={members.filter((m) => m.id !== self.id)} to={editing.to} onSent={putRequest} onClose={close} />
    case 'talk': { const person = members.find((m) => m.id === editing.to); return person ? <TalkDialog key={person.id} person={person} request={editing.request} onClose={close} /> : null }
    case 'task': return <TaskDialog task={editing.task} onClose={close} />
    case 'report': return <ReportDialog report={editing.report} did={didToday(get().tasks, get().requests, self.id)} onClose={close} />
    case 'call-all': return <CallAllDialog channel={editing.channel} onCalled={(room) => { addChannel(room); meet(room, null) }} onClose={close} />
    case 'meeting': return <MeetingRecord key={editing.id} id={editing.id} me={self.id} members={members} manage={manages} subscribe={subscribe} onClose={close} />
    case 'template': return <TemplateDialog onPick={(id) => meet(editing.channel, id)} onClose={close} />
    case 'new-group': return <NewGroupDialog people={members.filter((m) => m.id !== self.id)} onMade={openGroup} onClose={close} />
    case 'group': case 'add-people': return <GroupEditing id={editing.id} adding={editing.kind === 'add-people'} />
    case 'teams': return <TeamsDialog roles={roles} positions={positions} onClose={close} />
    case 'member': return <Managing {...editing} id={editing.member.id} />
    default: return null
  }
}
