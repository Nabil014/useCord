// What you can do from anywhere in the app. Each one changes the shared state, and asks the server when it has to.
import type { Channel, HelpRequest, Member, Message, Task, TemplateId } from '../../shared/schema.ts'
import { api, messageOf } from '../lib/api.ts'
import { channelIn, DAY, DECISIONS, MESSAGES, PEOPLE, TEAM } from '../lib/address.ts'
import { narrow } from '../lib/screen.ts'
import { selfOf } from './selectors.ts'
import { get, set, type Editing, type Ring } from './store.ts'

const hidePeople = () => (narrow() ? { people: { text: false, voice: false } } : {})

export const edit = (editing: Editing) => set({ editing })
export const closeDialog = () => set({ editing: null })
export const setNotice = (notice: string) => set({ notice })
/** Does something that may fail, and says why on screen. */
export const attempt = async (work: () => Promise<unknown>) => { try { await work() } catch (e) { setNotice(messageOf(e)) } }

/** The channels you can see. Being in a room that disappears from them means it was deleted or you lost access. */
export function updateChannels(channels: Channel[]) {
  const { callId, channels: known } = get()
  const has = (list: Channel[]) => list.some((c) => c.id === callId)
  const lost = !!callId && has(known) && !has(channels)
  set({ channels, ...(lost && { callId: null, notice: 'La sala se ha borrado o ya no tienes acceso.' }) })
}
/** One you just made, without waiting for the server to tell everyone. */
export const addChannel = (c: Channel) => updateChannels([...get().channels.filter((x) => x.id !== c.id), c])

/** What changes to put a channel on screen. */
const at = (c: Channel | undefined) => ({ current: c?.id, view: c?.direct ? 'direct' as const : 'team' as const, menu: false })
const find = (id: string | null) => get().channels.find((c) => c.id === id)

/** Opens a conversation, or enters a voice room: if there are people, with the microphone off. */
export const open = (c: Channel, muted = true) => set((s) => ({
  focus: null, drawing: null, ...at(c), ...hidePeople(),
  ...(c.type === 'voice' && { notice: '', callId: c.id, hush: c.id === s.callId ? s.hush : muted && Object.values(s.presence.voice).includes(c.id) }),
}))
/** Enters a room to meet: it is written down, and follows the template if there is one. */
export const meet = (c: Channel, template: TemplateId | null) => { open(c); set({ begin: { template } }) }
/** From the list: a room is looked at before entering. */
export const look = (c: Channel) => (c.type === 'voice' && c.id !== get().callId ? set({ focus: null, drawing: null, roomChat: null, ...at(c), ...hidePeople() }) : open(c))
/** Reading a room's chat doesn't need being in the call. */
export const showChat = (c: Channel) => set({ focus: null, ...at(c), roomChat: c.id, drawing: null, ...hidePeople() })
export const goTo = (id: string) => set({ focus: null, ...at(find(id)), roomChat: id, drawing: null })
/** Your private messages, with none open. */
export const showMessages = () => set({ focus: null, drawing: null, view: 'direct', current: undefined, menu: false, ...hidePeople() })
/** Your day. A call goes on meanwhile. */
export const showDay = () => set({ focus: null, drawing: null, view: 'day', menu: false, ...hidePeople() })
export const showWho = () => { showDay(); set({ view: 'people' }) }
export const showDecisions = () => { showDay(); set({ view: 'decisions' }) }
export const showTeam = () => { showDay(); set({ view: 'crew' }) }
/** Back or forward in the browser. A room is shown, not entered. */
export const visit = (path: string) => {
  const c = find(channelIn(path) ?? null)
  if (path === MESSAGES) showMessages()
  else if (path === DAY) showDay()
  else if (path === TEAM) showTeam()
  else if (path === PEOPLE) showWho()
  else if (path === DECISIONS) showDecisions()
  else set({ focus: null, drawing: null, ...at(c), roomChat: null })
}
export const jumpTo = (channel: string, message: number) => { goTo(channel); set({ searching: false, focus: { channel, message } }) }
export const toggleBoard = (c: Channel) => set((s) => ({ drawing: s.drawing === c.id ? null : c.id, ...hidePeople() }))
export const toggleRoomChat = (c: Channel, isOpen: boolean) => set({ drawing: null, roomChat: isOpen ? null : c.id })
export const togglePeople = (kind: Channel['type']) => set((s) => ({ menu: false, people: { ...s.people, [kind]: !s.people[kind] } }))

export const startCall = (c: Channel) => { open(c); set({ notice: '', callId: c.id, hush: false }) }
export const leaveCall = (notice = '') => set({ notice, callId: null, begin: null })
/** Back to the call you are in. */
export const showCall = () => set((s) => ({ ...at(find(s.callId)), roomChat: null, drawing: null }))
/** You ended the transcript: its message is on the way to the room's chat. */
export const awaitTranscript = () => set((s) => ({ preparing: s.callId, ...at(find(s.callId)), roomChat: s.callId, drawing: null }))

export const messageTo = (m: Member, then: (c: Channel) => void = open) => attempt(async () => {
  const talk = await api<Channel>('/direct/' + m.id, { method: 'POST' })
  addChannel(talk)
  then(talk)
})
export const openTemporaryRoom = () => attempt(async () => {
  const room = await api<Channel>('/channels', { method: 'POST', body: { name: `Sala de ${selfOf(get()).name}`.slice(0, 40), type: 'voice', temporary: true } })
  addChannel(room)
  open(room)
})
export const openGroup = (made: Channel) => { addChannel(made); open(made) }
export const leaveGroup = (c: Channel) => {
  if (confirm(`¿Salir de "${c.name}"? Dejarás de ver sus mensajes; para volver, alguien del grupo tendrá que añadirte.`)) attempt(() => api(`/groups/${c.id}/people/me`, { method: 'DELETE' }))
}
export const removeMember = (m: Member) => {
  if (confirm(`¿Expulsar a ${m.name}? No podrá volver a entrar con esa cuenta.`)) attempt(() => api('/members/' + m.id, { method: 'DELETE' }))
}
export const toggleMute = (c: Channel) => attempt(() => api(`/channels/${c.id}/mute`, { method: 'PUT', body: { muted: !get().muted.includes(c.id) } }))
export const createInvite = () => attempt(async () => {
  const { code } = await api<{ code: string }>('/invites', { method: 'POST', body: { uses: 25 } })
  set({ invite: `${location.origin}/#invite=${code}` })
})

const put = <T extends { id: string | number }>(list: T[], item: T) => (list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item])
/** Something asked of you or by you, new or changed. */
export const putRequest = (request: HelpRequest) => set((s) => ({ requests: put(s.requests, request) }))
/** In the order the server gives them: first what is due first. */
export const putTask = (task: Task) => set((s) => ({ tasks: put(s.tasks, task).sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9') || a.created - b.created) }))
export const dropTask = (id: string) => set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) }))
export const putAnnouncement = (m: Message) => set((s) => ({ announcements: put(s.announcements, m) }))
export const dropAnnouncement = (id: number) => set((s) => ({ announcements: s.announcements.filter((m) => m.id !== id) }))
export const addRing = (ring: Ring) => set((s) => ({ rings: put(s.rings, ring) }))
export const dropRing = (id: string) => set((s) => ({ rings: s.rings.filter((r) => r.id !== id) }))
