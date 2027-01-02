// What each event from the server changes in the shared state.
import type { ServerEvent } from '../../shared/schema.ts'
import { toast } from 'sonner'
import { newsOf } from '../features/day/index.ts'
import { isSubscribed, notify } from '../features/push/index.ts'
import { summarize, summaryChanged, support } from '../features/transcription/index.ts'
import { play } from '../lib/sounds.ts'
import { dropAnnouncement, dropCall, dropTask, goTo, open, putAnnouncement, putRequest, putTask, setNotice, showDay, updateChannels } from '../store/actions.ts'
import { isQuiet, readingOf, selfOf, waitingOf } from '../store/selectors.ts'
import { get, set } from '../store/store.ts'

type Arrived<T extends ServerEvent['t']> = Extract<ServerEvent, { t: T }>

/** A message you aren't looking at: it is counted, and interrupts only if it is meant for you. */
function unseen({ message }: Arrived<'message'>) {
  const s = get(), me = s.account.id
  const { channelId, author, text, files } = message
  if (message.userId === me || (channelId === readingOf(s) && !document.hidden)) return
  const mentioned = message.mentions.includes(me), before = s.unread[channelId]
  set({ unread: { ...s.unread, [channelId]: { count: (before?.count ?? 0) + 1, mentions: (before?.mentions ?? 0) + Number(mentioned) } } })
  const from = s.channels.find((c) => c.id === channelId)
  const news = from?.mode === 'announce'
  if (news) putAnnouncement(message)
  if (message.callId || isQuiet(s) || s.muted.includes(channelId) || !(mentioned || from?.direct || news)) return
  play('message')
  if (document.hidden && isSubscribed()) return // Out of sight, the server sends it to this browser.
  const title = from?.group ? `${author} en ${from.name}` : from?.direct ? author : `${author} en #${from?.name ?? ''}`
  notify(me, title, (text || files[0]?.name || '').slice(0, 140), channelId, channelId, () => goTo(channelId))
}

/** Something asked of you, or an answer: it stays in your day, and is told when it is your turn. */
function requestChanged({ request, due }: Arrived<'request'>) {
  const s = get(), me = s.account.id, before = s.requests.find((r) => r.id === request.id)
  putRequest(request)
  const news = due ? `Han pasado los 15 minutos de ${request.from === me ? request.toName : request.fromName}` : before?.updated === request.updated ? '' : newsOf(request, me)
  // Only a blocker gets to who is concentrating.
  const urgent = request.kind === 'blocker' && request.to === me && selfOf(s).availability !== 'dnd'
  if (!news || (isQuiet(s) && !urgent)) return
  play('message')
  if (document.hidden && isSubscribed()) return
  if (document.hidden) return void notify(me, news, request.text.slice(0, 140), request.id, null, showDay)
  // In your day it is already on screen.
  if (s.view !== 'day') toast(news, { id: request.id, description: request.text.slice(0, 140), action: { label: 'Ver', onClick: showDay } })
}

/** Someone calls everyone. In another call it is only told; concentrating, only if it is urgent. */
function everyoneCalled({ message, channel, urgent }: Arrived<'call-all'>) {
  const s = get(), me = selfOf(s), roomId = message.callId!
  if (s.callId === roomId || me.availability === 'dnd' || (me.focus && !urgent)) return
  const title = `${message.author} llama a todos en ${channel}`
  const join = () => { const room = get().channels.find((c) => c.id === roomId); if (room) open(room) }
  if (s.callId) {
    play('message')
    return void toast(title, { id: roomId, duration: 30_000, description: message.text, action: { label: 'Unirme', onClick: join } })
  }
  set({ calls: [...s.calls, { message, channel, urgent }] })
  setTimeout(() => dropCall(message.id), 30_000)
  if (document.hidden && !isSubscribed()) notify(me.id, title, message.text, roomId, message.channelId, () => goTo(message.channelId))
}

function focusOver() {
  const n = waitingOf(get())
  play('message')
  toast('Terminó tu hora de concentración', { description: n ? n === 1 ? 'Te espera una cosa en Mi día.' : `Te esperan ${n} cosas en Mi día.` : 'Nadie te espera.', ...(n && { action: { label: 'Ver', onClick: showDay } }) })
}

/** You ended a transcript and it is ready: your browser sums it up if it can right away. Otherwise the card offers to. */
function transcriptDone({ channelId, file, empty }: Arrived<'transcript-done'>) {
  if (channelId !== get().preparing) return
  set({ preparing: null })
  if (file) support().then((s) => { if (s === 'ready') summarize(file).catch(() => {}) })
  if (empty) setNotice('No se anotó nada, así que no hay transcripción.')
}

export function receive(e: ServerEvent) {
  const { callId } = get()
  switch (e.t) {
    case 'server': return set({ server: e.server })
    case 'channels': updateChannels(e.channels); return set({ categories: e.categories })
    case 'roles': return set({ roles: e.roles })
    case 'positions': return set({ positions: e.positions })
    case 'members': return set({ members: e.members })
    case 'presence': return set({ presence: e, since: Object.fromEntries(Object.entries(e.ages).map(([id, age]) => [id, Date.now() - age])) })
    case 'message': return unseen(e)
    case 'message-updated': if (e.message.acks.includes(get().account.id)) dropAnnouncement(e.message.id); return
    case 'message-deleted': dropCall(e.id); return dropAnnouncement(e.id)
    case 'call-all': return everyoneCalled(e)
    case 'channel-muted': return set((s) => ({ muted: [...s.muted.filter((id) => id !== e.channelId), ...(e.muted ? [e.channelId] : [])] }))
    case 'muted': if (e.channelId === callId) setNotice('Un administrador te ha silenciado.'); return
    case 'move': if (e.from === callId) set({ callId: e.channelId, current: e.channelId, notice: 'Un administrador te ha movido de sala.' }); return
    case 'request': return requestChanged(e)
    case 'focus-over': return focusOver()
    case 'task': return putTask(e.task)
    case 'task-deleted': return dropTask(e.id)
    case 'summary': return summaryChanged(e.file)
    case 'transcript-done': return transcriptDone(e)
  }
}
