// Talking to someone: always with a reason, which stays as a request until someone says it is settled.
import { toast } from 'sonner'
import type { Channel, HelpRequest, TalkHow } from '../../shared/schema.ts'
import { api } from '../lib/api.ts'
import { addChannel, attempt, edit, leaveCall, open, putRequest, showCall, startCall } from './actions.ts'
import { callOf } from './selectors.ts'
import { get, set, useApp, type AppState } from './store.ts'
import { whereIs } from './where.ts'

/** How long it rings. After that the request stays in their day. */
const RING_MS = 30_000

export const whereOf = (s: Pick<AppState, 'members' | 'presence' | 'callId' | 'channels'>, id: string) => {
  const person = s.members.find((m) => m.id === id)
  return person ? whereIs(person, s.presence, s.callId, (room) => s.channels.some((c) => c.id === room && !c.direct)) : 'away'
}

/** From anywhere: about something already asked, or new. If there is nothing to decide, it does it. */
export function talkTo(id: string, request?: HelpRequest) {
  const s = get(), where = whereOf(s, id), name = s.members.find((m) => m.id === id)?.name ?? ''
  set({ menu: false, editing: null })
  if (where === 'here') {
    set({ speak: s.speak + 1 })
    showCall()
    toast(`Estás en la misma sala que ${name}`, { id: 'hablar', description: 'Tu micrófono está encendido: habla.' })
  } else if (where === 'free' && !s.callId && request) attempt(() => startTalk('call', id, { request: request.id }))
  else edit({ kind: 'talk', to: id, request })
}

/** Rings, enters their room, brings them to yours or knocks. */
export async function startTalk(how: TalkHow, to: string, about: { request?: string | undefined; text?: string; kind?: 'question' | 'blocker' }) {
  const before = callOf(get()), theirs = get().presence.voice[to]
  const request = await api<HelpRequest>('/talk', { method: 'POST', body: { how, to, ...about } })
  putRequest(request)
  const talk = { request: request.id, to, name: request.to === to ? request.toName : request.fromName, how, met: false }
  if (how === 'call') {
    const room = await api<Channel>('/direct/' + to, { method: 'POST' })
    addChannel(room)
    startCall(room)
    set({ talk: { ...talk, room: room.id, back: before && !before.direct && !before.guest ? before.id : null } })
  } else if (how === 'join') {
    const room = get().channels.find((c) => c.id === theirs)
    if (!room) return
    open(room)
    set({ talk: { ...talk, room: room.id, back: null } })
  } else {
    set({ talk: { ...talk, room: how === 'invite' ? before?.id ?? null : null, back: null } })
    toast(how === 'invite' ? `Invitaste a ${talk.name}` : 'Tocaste la puerta', { id: 'hablar', description: how === 'invite' ? 'Si no viene, el pedido queda en su Mi día.' : 'Te avisamos si abren.' })
  }
}

/** Keeps up with what you wanted to talk about: if they came, if nobody answers, and what is left when it is over. */
export function followTalk() {
  let timer: ReturnType<typeof setTimeout> | undefined
  const stop = watch((talk, met) => {
    clearTimeout(timer)
    const { back } = talk, room = get().channels.find((c) => c.id === back)
    if (met) settled(talk)
    if (room) toast(met ? 'Terminaron de hablar aparte' : `Estabas en ${room.name}`, { id: 'volver', duration: 60_000, action: { label: `Volver a ${room.name}`, onClick: () => open(room) } })
  }, (talk) => {
    clearTimeout(timer)
    if (talk?.how !== 'call' || talk.met) return
    timer = setTimeout(() => {
      leaveCall()
      toast(`${talk.name} no contestó`, { description: 'Tu pedido queda en su Mi día hasta que lo atienda.' })
    }, RING_MS)
  })
  return () => { clearTimeout(timer); stop() }
}

function watch(onEnd: (talk: NonNullable<AppState['talk']>, met: boolean) => void, onChange: (talk: AppState['talk']) => void) {
  return useApp.subscribe((s, before) => {
    const { talk } = s
    if (talk?.room && !talk.met && s.callId === talk.room && s.presence.voice[talk.to] === talk.room) return set({ talk: { ...talk, met: true } })
    if (talk !== before.talk) onChange(talk)
    if (!talk?.room || s.callId === talk.room || before.callId !== talk.room) return
    set({ talk: null })
    onEnd(talk, talk.met)
  })
}

/** Only a yes closes it. */
function settled({ request: id, name }: NonNullable<AppState['talk']>) {
  const request = get().requests.find((r) => r.id === id)
  if (!request || request.status === 'done') return
  toast(`¿Quedó resuelto con ${name}?`, { id: 'resuelto', duration: 60_000, description: request.text, action: { label: 'Sí', onClick: () => attempt(() => api('/requests/' + id, { method: 'POST', body: { action: 'resolve' } })) },
    cancel: { label: 'Todavía no', onClick: () => {} } })
}

/** They can't now, and said so: there is no point in waiting. */
export function answeredInstead(request: HelpRequest, before: HelpRequest | undefined) {
  const { talk } = get()
  if (talk?.request !== request.id || talk.met || talk.how !== 'call') return
  const later = !!request.later && !before?.later
  if (!later && request.replies.length <= (before?.replies.length ?? 0) && request.status !== 'done') return
  leaveCall()
  if (later) toast(`${talk.name} no puede ahora`, { description: 'Lo ven en 15 minutos: les avisamos a los dos.' })
}
