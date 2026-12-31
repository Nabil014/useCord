import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AVAILABILITY } from '../shared/schema.ts'
import type { Category, Channel, ClientEvent, Me, Member, Presence, ServerEvent, Theme, Unread } from '../shared/schema.ts'
import { AccountDialog, LogDialog, ServerDialog } from './Account.tsx'
import { Dialog, leads, TeamMemberDialog, CategoryDialog, ChannelDialog, MemberDialog, TeamsDialog } from './Admin.tsx'
import { api, ApiError, messageOf } from './api.ts'
import { clearDrafts } from './drafts.ts'
import { Call } from './Call.tsx'
import { Chat } from './Chat.tsx'
import { AddPeopleDialog, GroupDialog, GroupFace, NewGroupDialog } from './Groups.tsx'
import { IncomingCall } from './IncomingCall.tsx'
import { Icon, Logo } from './Icon.tsx'
import { Login } from './Login.tsx'
import { Members } from './Members.tsx'
import { assignPeople, Avatar, ShowProfile } from './Person.tsx'
import { MemberCard, ProfileDialog, teamsOf } from './Profile.tsx'
import { ProfileEditor } from './ProfileEditor.tsx'
import { Rail, type View } from './Rail.tsx'
import { Search } from './Search.tsx'
import { typingText, useTypists } from './typing.ts'
import { TypingDots } from './TypingDots.tsx'
import { moveChannel, Sidebar, type Layout, type Live } from './Sidebar.tsx'
import { clearNotices, isSubscribed, notify, usePush } from './push.ts'
import { play } from './sounds.ts'
import { ServerBanner, useTheme } from './Theme.tsx'
import { summarize, summaryChanged, support } from './transcription/summary.ts'

/** Heavy, so it is only downloaded when someone opens a whiteboard. Its fonts come from this server too. */
const Board = lazy(() => {
  Object.assign(window, { EXCALIDRAW_ASSET_PATH: '/excalidraw/' })
  return import('./Board.tsx').catch(() => ({ default: () => <p className="empty" role="alert">No se pudo abrir la pizarra. Recarga la página.</p> }))
})

type Editing =
  | { kind: 'server' }
  | { kind: 'channel'; channel?: Channel; categoryId: string | null }
  | { kind: 'category'; category?: Category }
  | { kind: 'profile' }
  | { kind: 'style' }
  | { kind: 'person'; id: string }
  | { kind: 'topic'; channel: Channel }
  | { kind: 'teams' }
  | { kind: 'new-group' }
  | { kind: 'group'; id: string }
  | { kind: 'add-people'; id: string }
  | { kind: 'account' }
  | { kind: 'log' }
  | { kind: 'member'; member: Member }

/** What the chat listens to: server events, plus our own notice that the socket came back. */
export type AppEvent = ServerEvent | { t: 'reconnected' }
export type Subscribe = (listener: (e: AppEvent) => void) => () => void

export function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined) // undefined: loading, null: signed out
  const [failed, setFailed] = useState('')
  const load = useCallback(() => {
    setFailed('')
    api<Me>('/me').then(setMe, (e) => (e instanceof ApiError && e.status === 401 ? (clearDrafts(), setMe(null)) : setFailed(messageOf(e))))
  }, [])
  useEffect(load, [load])
  if (failed) return <main className="failed"><div><Logo size={56} /><p>{failed}</p><button className="primary" onClick={load}>Reintentar</button></div></main>
  if (me === undefined) return null
  if (!me) return <Login onDone={load} />
  return <Home key={me.user.id} initial={me} onSignedOut={() => { clearDrafts(); setMe(null) }} />
}

/** The chat that a notice opened, once: `/?canal=…`, from `public/sw.js`. */
const linked = (channels: Channel[]) => {
  const url = new URL(location.href), id = url.searchParams.get('canal')
  return channels.find((c) => c.id === id)?.id
}

const narrow = () => innerWidth <= 1180

function Home({ initial, onSignedOut }: { initial: Me; onSignedOut: () => void }) {
  const { maxUpload } = initial
  const [channels, setChannels] = useState(initial.channels)
  const [server, setServer] = useState(initial.server)
  const [trial, setTrial] = useState<Theme>() // The one being tried on in «Editar servidor».
  const theme = trial ?? server.theme ?? 'classic'
  useTheme(theme)
  const [categories, setCategories] = useState(initial.categories)
  const [roles, setRoles] = useState(initial.roles)
  const [positions, setPositions] = useState(initial.positions)
  const [members, setMembers] = useState(initial.members)
  // Your own name and photo change like anyone's.
  const user = members.find((m) => m.id === initial.user.id)
    ?? { ...initial.user, roles: [], positions: {}, status: '', availability: 'available' as const, avatar: 0, banner: 0, color: null, accent: null, lettering: 'normal' as const, frame: 'none' as const }
  const [editing, setEditing] = useState<Editing | null>(null)
  const known = useRef(initial.channels)
  const [presence, setPresence] = useState<Omit<Presence, 't'>>({ online: [], voice: {}, muted: [], deaf: [], cameras: [], topics: {}, ages: {}, transcribing: {} })
  /** When each room got its first person, on this computer's clock. */
  const [since, setSince] = useState<Record<string, number>>({})
  const [current, setCurrent] = useState(() => linked(initial.channels) ?? initial.channels.find((c) => c.type === 'text' && !c.direct)?.id)
  const [callId, setCallId] = useState<string | null>(null)
  /** Where the call puts its controls in the sidebar: the panel, and the microphone and sound beside your name. */
  const [panel, setPanel] = useState<HTMLElement | null>(null)
  const [voice, setVoice] = useState<HTMLElement | null>(null)
  const [entry, setEntry] = useState({ muted: false, deaf: false })
  const micOff = entry.muted || entry.deaf
  /** Your microphone, sound and camera in that call, for everyone's channel list. */
  const [media, setMedia] = useState({ muted: false, deaf: false, camera: false })
  const [unread, setUnread] = useState<Record<string, Unread>>(initial.unread)
  const [muted, setMuted] = useState(initial.muted)
  const silenced = useRef(muted)
  silenced.current = muted
  const [searching, setSearching] = useState(false)
  const [focus, setFocus] = useState<{ channel: string; message: number } | null>(null)
  const push = usePush(user.id)
  const [connected, setConnected] = useState(false)
  const [notice, setNotice] = useState('')
  const [menu, setMenu] = useState(false)
  /** What the sidebar lists. */
  const [view, setView] = useState<View>('team')
  const [talking, setTalking] = useState<Record<string, Live>>({})
  // A call needs the room, so the member list starts closed there and on small screens.
  const [people, setPeople] = useState(() => ({ text: !narrow(), voice: false }))
  /** The voice room whose chat is open. */
  const [roomChat, setRoomChat] = useState<string | null>(() => linked(initial.channels) ?? null)
  /** The chat whose transcript you just ended, until its message arrives. */
  const [preparing, setPreparing] = useState<string | null>(null)
  const preparingNow = useRef(preparing)
  preparingNow.current = preparing
  useEffect(() => {
    if (!preparing) return
    const timer = setTimeout(() => setPreparing(null), 20_000) // If the notice of its end gets lost.
    return () => clearTimeout(timer)
  }, [preparing])
  /** The channel whose whiteboard is open. */
  const [drawing, setDrawing] = useState<string | null>(null)
  const socket = useRef<WebSocket | null>(null)
  const tell = useCallback((e: ClientEvent) => { if (socket.current?.readyState === 1) socket.current.send(JSON.stringify(e)) }, [])
  const listeners = useRef(new Set<(e: AppEvent) => void>())
  const live = useRef<{ callId: string | null; current: string | undefined }>({ callId: null, current: undefined })
  useEffect(() => {
    if (!callId) setMedia({ muted: micOff, deaf: entry.deaf, camera: false })
  }, [callId, micOff, entry.deaf])
  const mediaNow = useRef(media)
  mediaNow.current = media
  known.current = channels
  /** «No molestar»: nothing rings or pops up. */
  const dnd = user.availability === 'dnd'
  const quiet = useRef(dnd)
  quiet.current = dnd

  // Being in a room that disappears from your list means it was deleted or you lost access.
  const updateChannels = (next: Channel[]) => {
    const id = live.current.callId
    if (id && known.current.some((c) => c.id === id) && !next.some((c) => c.id === id)) {
      setCallId(null)
      setNotice('La sala se ha borrado o ya no tienes acceso.')
    }
    known.current = next
    setChannels(next)
  }

  const goTo = (id: string) => { setFocus(null); setCurrent(id); setRoomChat(id); setDrawing(null); setMenu(false) }
  useEffect(() => {
    history.replaceState(null, '', location.pathname + location.hash) // Reloading must not open the notice's chat again.
    const clicked = ({ data }: MessageEvent) => { if (data?.t === 'open' && known.current.some((c) => c.id === data.channel)) goTo(data.channel) }
    navigator.serviceWorker?.addEventListener('message', clicked)
    const visible = () => tell({ t: 'visible', visible: !document.hidden })
    document.addEventListener('visibilitychange', visible)
    return () => { navigator.serviceWorker?.removeEventListener('message', clicked); document.removeEventListener('visibilitychange', visible) }
  }, [])

  useEffect(() => {
    let stopped = false, retry = 0, timer: ReturnType<typeof setTimeout>, opened = false
    const connect = () => {
      const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`)
      socket.current = ws
      ws.onopen = () => {
        retry = 0
        setConnected(true)
        ws.send(JSON.stringify({ t: 'voice', channelId: live.current.callId, ...mediaNow.current }))
        tell({ t: 'visible', visible: !document.hidden })
        // Also the first time: a message may have arrived between loading the chat and connecting.
        for (const f of listeners.current) f({ t: 'reconnected' })
        if (opened) {
          api<Me>('/me').then((m) => { setServer(m.server); updateChannels(m.channels); setCategories(m.categories); setRoles(m.roles); setPositions(m.positions); setMembers(m.members); setUnread(m.unread); setMuted(m.muted) }).catch(() => {})
        }
        opened = true
      }
      ws.onmessage = ({ data }) => {
        const e = JSON.parse(data) as ServerEvent
        if (e.t === 'server') setServer(e.server)
        if (e.t === 'channels') { updateChannels(e.channels); setCategories(e.categories) }
        if (e.t === 'roles') setRoles(e.roles)
        if (e.t === 'positions') setPositions(e.positions)
        if (e.t === 'muted' && e.channelId === live.current.callId) setNotice('Un administrador te ha silenciado.')
        if (e.t === 'move' && e.from === live.current.callId) {
          setCallId(e.channelId)
          setCurrent(e.channelId)
          setNotice('Un administrador te ha movido de sala.')
        }
        if (e.t === 'members') setMembers(e.members)
        if (e.t === 'summary') summaryChanged(e.file)
        if (e.t === 'transcript-done' && e.channelId === preparingNow.current) {
          setPreparing(null)
          // You ended it: your browser sums it up if it can right away. Otherwise the card offers to.
          const { file } = e
          if (file) support().then((s) => { if (s === 'ready') summarize(file).catch(() => {}) })
          if (e.empty) setNotice('No se anotó nada, así que no hay transcripción.')
        }
        if (e.t === 'presence') {
          setPresence(e)
          setSince(Object.fromEntries(Object.entries(e.ages).map(([id, age]) => [id, Date.now() - age])))
        }
        if (e.t === 'message' && (e.message.channelId !== live.current.current || document.hidden) && e.message.userId !== user.id) {
          const { channelId, author, text, files } = e.message
          const mentioned = e.message.mentions.includes(user.id)
          setUnread((u) => ({ ...u, [channelId]: { count: (u[channelId]?.count ?? 0) + 1, mentions: (u[channelId]?.mentions ?? 0) + Number(mentioned) } }))
          // Only what is meant for you interrupts: mentions and private messages.
          const from = known.current.find((c) => c.id === channelId)
          const interrupts = !quiet.current && !silenced.current.includes(channelId) && (mentioned || from?.direct)
          if (interrupts) play('message')
          // Out of sight, the server sends it to this browser.
          if (interrupts && !(document.hidden && isSubscribed())) {
            notify(user.id, from?.group ? `${author} en ${from.name}` : from?.direct ? author : `${author} en #${from?.name ?? ''}`, (text || files[0]?.name || '').slice(0, 140), channelId, channelId, () => goTo(channelId))
          }
        }
        if (e.t === 'channel-muted') setMuted((all) => [...all.filter((id) => id !== e.channelId), ...(e.muted ? [e.channelId] : [])])
        for (const f of listeners.current) f(e)
      }
      ws.onclose = async () => {
        if (stopped) return
        setConnected(false)
        try { await api('/me') } catch (e) { if (e instanceof ApiError && e.status === 401) return onSignedOut() }
        if (!stopped) timer = setTimeout(connect, Math.min(15_000, 500 * 2 ** retry++))
      }
    }
    connect()
    return () => { stopped = true; clearTimeout(timer); socket.current?.close() }
  }, [])

  useEffect(() => {
    if (socket.current?.readyState === 1) socket.current.send(JSON.stringify({ t: 'voice', channelId: callId, ...media }))
  }, [callId, media.muted, media.deaf, media.camera])

  const shared = channels.filter((c) => !c.direct)
  /** The teams you run. */
  const led = user.roles.filter((t) => leads(user, t, positions))
  const asLeader = user.admin ? undefined : led
  const direct = channels.filter((c) => c.direct)
  const channel = channels.find((c) => c.id === current) ?? shared.find((c) => c.type === 'text')
  // The sidebar follows the conversation you open, from wherever you open it.
  useEffect(() => setView(channel?.direct ? 'direct' : 'team'), [channel?.id])
  const boardOpen = !!channel && drawing === channel.id
  const chatOpen = channel?.type === 'voice' && roomChat === channel.id && !boardOpen
  // The conversation on screen, if any: its messages are read, not counted.
  const reading = (channel?.type === 'text' && !boardOpen) || chatOpen ? channel?.id : undefined
  live.current = { callId, current: reading }
  useEffect(() => {
    const seen = () => {
      if (document.hidden || !reading) return
      setUnread((u) => (u[reading] ? { ...u, [reading]: { count: 0, mentions: 0 } } : u))
      clearNotices(reading)
    }
    seen()
    document.addEventListener('visibilitychange', seen)
    return () => document.removeEventListener('visibilitychange', seen)
  }, [reading])
  /** Reading a room's chat doesn't need being in the call. */
  const showChat = (c: Channel) => {
    setFocus(null)
    setCurrent(c.id)
    setRoomChat(c.id)
    setDrawing(null)
    setMenu(false)
    if (narrow()) setPeople({ text: false, voice: false })
  }
  // Mentions and private messages also show on the browser tab.
  const waiting = channels.reduce((n, c) => n + ((c.direct ? unread[c.id]?.count : unread[c.id]?.mentions) ?? 0), 0)
  useEffect(() => { document.title = waiting ? `(${waiting}) ${server.name}` : server.name }, [waiting, server.name])
  const call = channels.find((c) => c.id === callId)
  const subscribe: Subscribe = useCallback((f) => { listeners.current.add(f); return () => { listeners.current.delete(f) } }, [])
  const typists = useTypists(subscribe)
  // What the side panel says about the chats that aren't on screen; the open one says it over its own box.
  const onScreen = channel && ((channel.type === 'text' && !boardOpen) || chatOpen) ? channel.id : undefined
  const writing: Record<string, string> = {}
  for (const [id, who] of Object.entries(typists)) {
    const text = typingText(who.map((u) => members.find((m) => m.id === u)?.name ?? '').filter(Boolean))
    if (text && id !== onScreen) writing[id] = text
  }
  const leave = useCallback((message = '') => {
    setNotice(message)
    setCallId(null)
  }, [])
  const open = (c: Channel) => {
    setFocus(null)
    setDrawing(null)
    setCurrent(c.id)
    setMenu(false)
    if (narrow()) setPeople({ text: false, voice: false })
    if (c.type === 'voice') { setNotice(''); setCallId(c.id) }
  }
  const startCall = (c: Channel) => { open(c); setNotice(''); setCallId(c.id) }
  // A private conversation where the other person is waiting.
  const [ignored, setIgnored] = useState<string[]>([])
  const ringing = channels.find((c) => !!c.peer && c.id !== callId && presence.voice[c.peer] === c.id && !ignored.includes(c.id))
  useEffect(() => { setIgnored((list) => list.filter((id) => channels.some((c) => c.id === id && presence.voice[c.peer!] === id))) }, [presence])
  useEffect(() => {
    if (!ringing || quiet.current || !document.hidden) return
    return notify(user.id, `${ringing.name} te está llamando`, '', 'call' + ringing.id, ringing.id, () => {})
  }, [ringing?.id])
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]')) return
      setMenu(false)
      if (narrow()) setPeople({ text: false, voice: false })
    }
    addEventListener('keydown', escape)
    return () => removeEventListener('keydown', escape)
  }, [])
  const attempt = async (work: () => Promise<unknown>) => { try { await work() } catch (e) { setNotice(messageOf(e)) } }

  const [invite, setInvite] = useState<string | null>(null)
  const inside = (id: string) => members.filter((m) => presence.voice[m.id] === id)
  const online = new Set(presence.online)
  useMemo(() => assignPeople(members), [members])

  const reorder = (layout: Layout) => attempt(() => api('/layout', { method: 'PUT', body: layout }))
  const message = (m: Member, then = open) => attempt(async () => {
    const talk = await api<Channel>('/direct/' + m.id, { method: 'POST' })
    updateChannels([...known.current.filter((c) => c.id !== talk.id), talk])
    then(talk)
  })
  const showProfile = useCallback((id: string) => setEditing(id === user.id ? { kind: 'profile' } : { kind: 'person', id }), [user.id])
  const person = editing?.kind === 'person' ? members.find((m) => m.id === editing.id) : undefined
  const personRoom = person && channels.find((c) => c.id === presence.voice[person.id])
  /** The group on screen: its side list shows who is in it instead of the whole team. */
  const group = channel?.group
  const inGroup = group && members.filter((m) => m.id === user.id || group.people.includes(m.id))
  const editedGroup = editing?.kind === 'group' || editing?.kind === 'add-people' ? channels.find((c) => c.id === editing.id && c.group) : undefined
  const madeGroup = (made: Channel) => {
    updateChannels([...known.current.filter((c) => c.id !== made.id), made])
    open(made)
  }
  const leaveGroup = (c: Channel) => {
    if (confirm(`¿Salir de "${c.name}"? Dejarás de ver sus mensajes; para volver, alguien del grupo tendrá que añadirte.`)) attempt(() => api(`/groups/${c.id}/people/me`, { method: 'DELETE' }))
  }
  const temporaryRoom = () => attempt(async () => {
    const room = await api<Channel>('/channels', { method: 'POST', body: { name: `Sala de ${user.name}`.slice(0, 40), type: 'voice', temporary: true } })
    updateChannels([...known.current.filter((c) => c.id !== room.id), room])
    open(room)
  })

  const kind = channel?.type ?? 'text'
  const calling = !!callId && callId === channel?.id && !boardOpen

  return (
    <ShowProfile value={showProfile}>
    <div className={'home' + (menu ? ' menu-open' : '') + (people[kind] ? ' people-open' : '')}>
      <a className="skip" href="#content" onClick={(e) => { e.preventDefault(); document.getElementById('content')!.focus() }}>Saltar al contenido</a>
      <nav aria-label="Canales">
        <Rail server={server} view={view} direct={direct} unread={unread} writing={writing} inVoice={shared.some((c) => c.id === callId)} onView={setView} onOpen={open} />
        <div className="side">
          {view === 'team' && <ServerBanner theme={theme} />}
          <header className="side-top"><h1>{view === 'team' ? server.name : 'Mensajes privados'}</h1>
            {view === 'direct' && <button className="icon" aria-label="Nuevo grupo" title="Crear un grupo" onClick={() => setEditing({ kind: 'new-group' })}><Icon name="plus" /></button>}
            {view === 'team' && <>
              {!!user.admin && <button className="icon" aria-label="Editar servidor" title="Editar servidor" onClick={() => setEditing({ kind: 'server' })}><Icon name="edit" /></button>}
              {!!user.admin && <button className="icon" aria-label="Categoría" title="Crear categoría" onClick={() => setEditing({ kind: 'category' })}><Icon name="folder" /></button>}
              {!user.admin && !!led.length && <button className="icon" aria-label="Canal de equipo" title="Crear canal de equipo" onClick={() => setEditing({ kind: 'channel', categoryId: null })}><Icon name="plus" /></button>}
              {!!user.admin && <button className="icon" aria-label="Sala temporal" title="Abrir una sala temporal" onClick={temporaryRoom}><Icon name="addVoice" /></button>}
            </>}
          </header>
          <div className="scroll">
            {view === 'team' ? <Sidebar categories={categories} channels={shared} admin={!!user.admin} current={channel?.id} callId={callId}
              unread={unread} writing={writing} silenced={muted} onMute={(c) => attempt(() => api(`/channels/${c.id}/mute`, { method: 'PUT', body: { muted: !muted.includes(c.id) } }))} inside={inside} live={talking} muted={presence.muted} deaf={presence.deaf} cameras={presence.cameras} topics={presence.topics} since={since} onTopic={(channel) => setEditing({ kind: 'topic', channel })} onOpen={open} onChat={showChat} onLayout={reorder}
              onEdit={(c) => setEditing({ kind: 'channel', channel: c, categoryId: c.categoryId })}
              onAdd={(categoryId) => setEditing({ kind: 'channel', categoryId })}
              onEditCategory={(category) => setEditing({ kind: 'category', category })} />
              : <section aria-label="Mensajes privados">
                {!direct.length && <p className="hint">Aún no tienes conversaciones. Empieza una desde la lista de miembros o crea un grupo con «+».</p>}
                <ul>{direct.map((c) => (
                  <li key={c.id}><div className={'channel talk' + (channel?.id === c.id ? ' active' : '')}>
                    <button onClick={() => open(c)} aria-current={channel?.id === c.id ? 'page' : undefined}>
                      <span className="face">{c.group ? <GroupFace /> : <Avatar id={c.peer!} name={c.name} online={online.has(c.peer!)} />}<TypingDots who={writing[c.id]} /></span>
                      <span className="name">{c.name}<small>{c.group ? `${c.group.people.length + 1} ${c.group.people.length ? 'personas' : 'persona'}` : members.find((m) => m.id === c.peer)?.status}</small></span>
                      {!!unread[c.id]?.count && <b className="badge">{unread[c.id]!.count}</b>}
                    </button>
                  </div></li>
                ))}</ul>
              </section>}
            {push.state === 'off' && !push.asked && <button className="link" onClick={() => attempt(push.enable)}>Activar avisos</button>}
          </div>
          <div ref={setPanel} />
          <footer>
            <button className="me" aria-label="Mi perfil" title={user.name} onClick={() => setEditing({ kind: 'profile' })}>
              <Avatar id={user.id} name={user.name} online={connected} />
              <span><strong>{user.name}</strong><small className="state">{!connected ? 'Sin conexión' : call ? (call.direct ? `En llamada con ${call.name}` : `En ${call.name}`)
                : user.status || (user.availability === 'available' ? 'En línea' : AVAILABILITY[user.availability])}</small>
                <small className="handle" aria-hidden="true">@{user.name}</small></span>
            </button>
            <span className="voice" ref={setVoice} />
            {!callId && <>
              <button className="icon" aria-pressed={micOff} title="Entrar con el micrófono silenciado" aria-label="Entrar con el micrófono silenciado"
                onClick={() => setEntry({ muted: !micOff, deaf: false })}>
                <Icon name={micOff ? 'micOff' : 'mic'} />
              </button>
              <button className="icon" aria-pressed={entry.deaf} title="Entrar ensordecido" aria-label="Entrar ensordecido"
                onClick={() => setEntry({ ...entry, deaf: !entry.deaf })}>
                <Icon name={entry.deaf ? 'deaf' : 'headphones'} />
              </button>
            </>}
            <button className="icon" aria-label="Mi cuenta" title="Ajustes" onClick={() => setEditing({ kind: 'account' })}><Icon name="settings" /></button>
          </footer>
        </div>
      </nav>
      <main className={(calling && channel?.type === 'voice' ? 'calling' : '') + (chatOpen && calling ? ' with-chat' : '')} id="content" tabIndex={-1}>
        <div className="top">
          <button className="square menu" aria-label="Canales" onClick={() => setMenu(!menu)} aria-expanded={menu}><Icon name={menu ? 'close' : 'menu'} /></button>
          {group ? <GroupFace /> : channel?.direct ? <Avatar id={channel.peer!} name={channel.name} online={online.has(channel.peer!)} />
            : channel && <Icon name={channel.private ? 'lock' : channel.type === 'text' ? 'hash' : 'voice'} size={22} />}
          <h2>{channel?.name ?? 'Sin canales'}</h2>
          {!connected && <span className="status" role="status">Reconectando…</span>}
          {channel?.type === 'voice' && <button className="square room-chat" aria-label="Chat de la sala" title="Chat de la sala" aria-pressed={chatOpen}
            onClick={() => { setDrawing(null); setRoomChat(chatOpen ? null : channel.id) }}>
            <Icon name="chat" />{!!unread[channel.id]?.count && <b className="badge">{unread[channel.id]!.count}</b>}
          </button>}
          {channel && <button className="square" aria-label="Pizarra" title="Pizarra" aria-pressed={boardOpen}
            onClick={() => { setDrawing(boardOpen ? null : channel.id); if (narrow()) setPeople({ text: false, voice: false }) }}><Icon name="draw" /></button>}
          {!!channel?.peer && callId !== channel.id && <button className="square" aria-label="Llamar" title="Llamar" onClick={() => startCall(channel)}><Icon name="phone" /></button>}
          <button className="square" aria-label="Miembros" title="Miembros" aria-expanded={people[kind]}
            onClick={() => { setMenu(false); setPeople((p) => ({ ...p, [kind]: !p[kind] })) }}><Icon name="users" /></button>
          <button className="find" aria-label="Buscar" title="Buscar mensajes" onClick={() => setSearching(true)}><span>Buscar</span><Icon name="search" size={16} /></button>
        </div>
        {notice && <p className="notice" role="alert">{notice}<button className="icon" aria-label="Cerrar aviso" onClick={() => setNotice('')}><Icon name="close" size={16} /></button></p>}
        {boardOpen && <Suspense fallback={<p className="empty" role="status">Abriendo la pizarra…</p>}>
          <Board key={'board' + channel.id} channel={channel} members={members} subscribe={subscribe} tell={tell} />
        </Suspense>}
        {channel && ((channel.type === 'text' && !boardOpen) || chatOpen) && <Chat key={'chat' + channel.id} channel={channel} channels={channels} user={user} members={members} maxUpload={maxUpload} subscribe={subscribe} tell={tell} typists={typists[channel.id] ?? []} preparing={preparing === channel.id}
          focus={focus?.channel === channel.id ? focus.message : undefined} />}
        {channel?.type === 'voice' && callId !== channel.id && !boardOpen && (
          <div className="empty"><p>No estás en esta sala.</p><button className="primary" onClick={() => open(channel)}>Entrar</button></div>
        )}
        {callId && <Call key={'call' + callId} channelId={callId} name={call?.name ?? ''} panel={panel} voice={voice} visible={calling && !(chatOpen && narrow())} // On a phone the chat takes the screen.
          onShow={() => { setCurrent(callId); setRoomChat(null); setDrawing(null) }} onLeave={leave} user={user} subscribe={subscribe} onPeople={setTalking} entry={entry} transcribing={presence.transcribing[callId]} nameOf={(id) => members.find((m) => m.id === id)?.name ?? 'Alguien'} onMedia={setMedia}
          onTranscriptEnd={() => { setPreparing(callId); setCurrent(callId); setRoomChat(callId); setDrawing(null) }} deafened={presence.deaf} moderate={!!call?.manage}
          onMessage={(id) => { const m = members.find((x) => x.id === id); if (m) message(m) }}
          rooms={shared.filter((c) => c.type === 'voice' && c.id !== callId && (user.admin || c.manage))} />}
      </main>
      {people[kind] && <aside aria-label="Miembros">
        {group && <div className="manage">
          <button onClick={() => setEditing({ kind: 'add-people', id: channel.id })}>Añadir</button>
          <button onClick={() => setEditing({ kind: 'group', id: channel.id })}>Editar</button>
          <button onClick={() => leaveGroup(channel)}>Salir</button>
        </div>}
        {!group && !!user.admin && <div className="manage">
          <button onClick={() => attempt(async () => {
            const { code } = await api<{ code: string }>('/invites', { method: 'POST', body: { uses: 25 } })
            setInvite(`${location.origin}/#invite=${code}`)
          })}>Invitar</button>
          <button onClick={() => setEditing({ kind: 'teams' })}>Equipos</button>
          <button onClick={() => setEditing({ kind: 'log' })}>Registro</button>
        </div>}
        {!group && invite && <div className="invite">
            <strong>Entra a {server.name}</strong>
            <small>Sirve para 25 personas durante 7 días.</small>
            <input readOnly value={invite} aria-label="Enlace de invitación" onFocus={(e) => e.target.select()} />
            <button onClick={() => navigator.clipboard.writeText(invite).then(() => setInvite(null), () => setNotice('Copia el enlace a mano.'))}>Copiar enlace</button>
          </div>}
        <Members members={inGroup ?? members} roles={group ? [] : roles} channels={channels} online={online} voice={presence.voice} self={user.id} admin={!group && !!user.admin} positions={positions} leader={!group && !!led.length}
          onMessage={message} onManage={(member) => setEditing({ kind: 'member', member })} onRemove={(m) => {
            if (confirm(`¿Expulsar a ${m.name}? No podrá volver a entrar con esa cuenta.`)) attempt(() => api('/members/' + m.id, { method: 'DELETE' }))
          }} />
      </aside>}
      {ringing && <IncomingCall silent={dnd} from={ringing} onAnswer={() => startCall(ringing)} onIgnore={() => setIgnored((list) => [...list, ringing.id])} />}
      {searching && <Search channels={channels} onClose={() => setSearching(false)}
        onPick={(m) => { setSearching(false); setMenu(false); setCurrent(m.channelId); setRoomChat(m.channelId); setDrawing(null); setFocus({ channel: m.channelId, message: m.id }) }} />}
      {editing?.kind === 'channel' && <ChannelDialog channel={editing.channel} categoryId={editing.categoryId} categories={categories} roles={roles} led={asLeader}
        onMove={(id, categoryId) => api('/layout', { method: 'PUT', body: moveChannel(categories, known.current.filter((c) => !c.direct), id, categoryId) })}
        onClose={() => setEditing(null)} />}
      {editing?.kind === 'server' && <ServerDialog server={server} theme={theme} onTheme={setTrial} onSaved={setServer} onClose={() => { setTrial(undefined); setEditing(null) }} />}
      {editing?.kind === 'category' && <CategoryDialog category={editing.category} onClose={() => setEditing(null)} />}
      {editing?.kind === 'topic' && <Dialog title={`Estado de ${editing.channel.name}`} onClose={() => setEditing(null)}
        onSave={(data) => api(`/voice/${editing.channel.id}/status`, { method: 'PUT', body: { status: data.get('status') } })}>
        <label>¿Qué está pasando en la sala?<input name="status" defaultValue={presence.topics[editing.channel.id] ?? ''} maxLength={60} autoFocus /></label>
        <p className="hint">Lo ve quien puede ver la sala. Se borra cuando queda vacía; déjalo en blanco para quitarlo.</p>
      </Dialog>}
      {person && <MemberCard key={person.id} member={person} online={online.has(person.id)} teams={teamsOf(person, roles, positions)}
        room={personRoom && { name: personRoom.direct ? 'En llamada' : `En ${personRoom.name}`, since: since[personRoom.id],
          onJoin: personRoom.direct || personRoom.id === callId ? undefined : () => { setEditing(null); open(personRoom) } }}
        onMessage={() => { setEditing(null); setMenu(false); message(person) }}
        onCall={() => { setEditing(null); setMenu(false); message(person, startCall) }} onClose={() => setEditing(null)} />}
      {editing?.kind === 'profile' && <ProfileDialog me={user} teams={teamsOf(user, roles, positions)} onStyle={() => setEditing({ kind: 'style' })} onSettings={() => setEditing({ kind: 'account' })} onClose={() => setEditing(null)} />}
      {editing?.kind === 'account' && <AccountDialog me={user} push={push} account={initial.user} onStyle={() => setEditing({ kind: 'style' })} onSignOut={() => api('/logout', { method: 'POST' }).finally(onSignedOut)} onClose={() => setEditing(null)} />}
      {editing?.kind === 'style' && <ProfileEditor me={user} teams={teamsOf(user, roles, positions)} onClose={() => setEditing(null)} />}
      {editing?.kind === 'log' && <LogDialog onClose={() => setEditing(null)} />}
      {editing?.kind === 'new-group' && <NewGroupDialog people={members.filter((m) => m.id !== user.id)} onMade={madeGroup} onClose={() => setEditing(null)} />}
      {editing?.kind === 'group' && editedGroup && <GroupDialog channel={editedGroup} owner={editedGroup.group!.owner === user.id} onClose={() => setEditing(null)} />}
      {editing?.kind === 'add-people' && editedGroup && <AddPeopleDialog channel={editedGroup} people={members.filter((m) => m.id !== user.id && !editedGroup.group!.people.includes(m.id))} onClose={() => setEditing(null)} />}
      {editing?.kind === 'teams' && <TeamsDialog roles={roles} positions={positions} onClose={() => setEditing(null)} />}
      {editing?.kind === 'member' && (user.admin
        ? <MemberDialog member={members.find((m) => m.id === editing.member.id) ?? editing.member} self={editing.member.id === user.id} roles={roles} positions={positions} onClose={() => setEditing(null)} />
        : <TeamMemberDialog member={members.find((m) => m.id === editing.member.id) ?? editing.member} roles={roles.filter((r) => led.includes(r.id))} positions={positions} onClose={() => setEditing(null)} />)}
    </div>
    </ShowProfile>
  )
}
