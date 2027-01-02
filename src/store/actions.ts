// What you can do from anywhere in the app. Each one changes the shared state, and asks the server when it has to.
import type { Channel, Member } from '../../shared/schema.ts'
import { api, messageOf } from '../lib/api.ts'
import { narrow } from '../lib/screen.ts'
import { selfOf } from './selectors.ts'
import { get, set, type Editing } from './store.ts'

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
const addChannel = (c: Channel) => updateChannels([...get().channels.filter((x) => x.id !== c.id), c])

/** Opens a conversation, or enters a voice room. */
export const open = (c: Channel) => set({
  focus: null, drawing: null, current: c.id, menu: false, ...hidePeople(), ...(c.type === 'voice' && { notice: '', callId: c.id }),
})
/** Reading a room's chat doesn't need being in the call. */
export const showChat = (c: Channel) => set({ focus: null, current: c.id, roomChat: c.id, drawing: null, menu: false, ...hidePeople() })
export const goTo = (id: string) => set({ focus: null, current: id, roomChat: id, drawing: null, menu: false })
export const jumpTo = (channel: string, message: number) => { goTo(channel); set({ searching: false, focus: { channel, message } }) }
export const toggleBoard = (c: Channel) => set((s) => ({ drawing: s.drawing === c.id ? null : c.id, ...hidePeople() }))
export const toggleRoomChat = (c: Channel, isOpen: boolean) => set({ drawing: null, roomChat: isOpen ? null : c.id })
export const togglePeople = (kind: Channel['type']) => set((s) => ({ menu: false, people: { ...s.people, [kind]: !s.people[kind] } }))

export const startCall = (c: Channel) => { open(c); set({ notice: '', callId: c.id }) }
export const leaveCall = (notice = '') => set({ notice, callId: null })
/** Back to the call you are in. */
export const showCall = () => set((s) => ({ current: s.callId ?? undefined, roomChat: null, drawing: null }))
/** You ended the transcript: its message is on the way to the room's chat. */
export const awaitTranscript = () => set((s) => ({ preparing: s.callId, current: s.callId ?? undefined, roomChat: s.callId, drawing: null }))

export const messageTo = (m: Member, then = open) => attempt(async () => {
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
