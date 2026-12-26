import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Category, Channel, Me, Member, Presence, ServerEvent, Unread } from '../shared/schema.ts'
import { AccountDialog, LogDialog } from './Account.tsx'
import { leads, TeamMemberDialog, CategoryDialog, ChannelDialog, MemberDialog, TeamsDialog } from './Admin.tsx'
import { api, ApiError, messageOf } from './api.ts'
import { Call } from './Call.tsx'
import { Chat } from './Chat.tsx'
import { IncomingCall } from './IncomingCall.tsx'
import { Icon, Logo } from './Icon.tsx'
import { Login } from './Login.tsx'
import { assignPeople, Avatar, personStyle } from './Person.tsx'
import { Search } from './Search.tsx'
import { moveChannel, Sidebar, type Layout } from './Sidebar.tsx'
import { play } from './sounds.ts'

type Editing =
  | { kind: 'channel'; channel?: Channel; categoryId: string | null }
  | { kind: 'category'; category?: Category }
  | { kind: 'teams' }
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
    api<Me>('/me').then(setMe, (e) => (e instanceof ApiError && e.status === 401 ? setMe(null) : setFailed(messageOf(e))))
  }, [])
  useEffect(load, [load])
  if (failed) return <main className="failed"><div><Logo size={56} /><p>{failed}</p><button className="primary" onClick={load}>Reintentar</button></div></main>
  if (me === undefined) return null
  if (!me) return <Login onDone={load} />
  return <Home key={me.user.id} initial={me} onSignedOut={() => setMe(null)} />
}

const narrow = () => innerWidth <= 1180

function Home({ initial, onSignedOut }: { initial: Me; onSignedOut: () => void }) {
  const { maxUpload } = initial
  const [channels, setChannels] = useState(initial.channels)
  const [categories, setCategories] = useState(initial.categories)
  const [roles, setRoles] = useState(initial.roles)
  const [positions, setPositions] = useState(initial.positions)
  const [members, setMembers] = useState(initial.members)
  // Your own name and photo change like anyone's.
  const user = members.find((m) => m.id === initial.user.id)
    ?? { ...initial.user, roles: [], positions: {}, status: '', avatar: 0 }
  const [editing, setEditing] = useState<Editing | null>(null)
  const known = useRef(initial.channels)
  const [presence, setPresence] = useState<Pick<Presence, 'online' | 'voice'>>({ online: [], voice: {} })
  const [current, setCurrent] = useState(initial.channels.find((c) => c.type === 'text' && !c.direct)?.id)
  const [callId, setCallId] = useState<string | null>(null)
  const [unread, setUnread] = useState<Record<string, Unread>>(initial.unread)
  const [searching, setSearching] = useState(false)
  const [focus, setFocus] = useState<{ channel: string; message: number } | null>(null)
  const [alerts, setAlerts] = useState(() => ('Notification' in window ? Notification.permission : 'denied'))
  const [connected, setConnected] = useState(false)
  const [notice, setNotice] = useState('')
  const [menu, setMenu] = useState(false)
  // A call needs the room, so the member list starts closed there and on small screens.
  const [people, setPeople] = useState(() => ({ text: !narrow(), voice: false }))
  /** The voice room whose chat is open. */
  const [roomChat, setRoomChat] = useState<string | null>(null)
  const socket = useRef<WebSocket | null>(null)
  const listeners = useRef(new Set<(e: AppEvent) => void>())
  const live = useRef<{ callId: string | null; current: string | undefined }>({ callId: null, current: undefined })
  known.current = channels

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

  useEffect(() => {
    let stopped = false, retry = 0, timer: ReturnType<typeof setTimeout>, opened = false
    const connect = () => {
      const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`)
      socket.current = ws
      ws.onopen = () => {
        retry = 0
        setConnected(true)
        ws.send(JSON.stringify({ t: 'voice', channelId: live.current.callId }))
        if (opened) {
          api<Me>('/me').then((m) => { updateChannels(m.channels); setCategories(m.categories); setRoles(m.roles); setPositions(m.positions); setMembers(m.members); setUnread(m.unread) }).catch(() => {})
          for (const f of listeners.current) f({ t: 'reconnected' })
        }
        opened = true
      }
      ws.onmessage = ({ data }) => {
        const e = JSON.parse(data) as ServerEvent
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
        if (e.t === 'presence') setPresence(e)
        if (e.t === 'message' && (e.message.channelId !== live.current.current || document.hidden) && e.message.userId !== user.id) {
          const { channelId, author, text, fileName } = e.message
          const mentioned = e.message.mentions.includes(user.id)
          setUnread((u) => ({ ...u, [channelId]: { count: (u[channelId]?.count ?? 0) + 1, mentions: (u[channelId]?.mentions ?? 0) + Number(mentioned) } }))
          // Only what is meant for you interrupts: mentions and private messages.
          const from = known.current.find((c) => c.id === channelId)
          if (mentioned || from?.direct) play('message')
          if ((mentioned || from?.direct) && 'Notification' in window && Notification.permission === 'granted') {
            const note = new Notification(from?.direct ? author : `${author} en #${from?.name ?? ''}`, { body: (text || fileName || '').slice(0, 140), tag: channelId })
            note.onclick = () => { window.focus(); setCurrent(channelId); setRoomChat(channelId); note.close() }
          }
        }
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
    if (socket.current?.readyState === 1) socket.current.send(JSON.stringify({ t: 'voice', channelId: callId }))
  }, [callId])

  const shared = channels.filter((c) => !c.direct)
  /** The teams you run. */
  const led = user.roles.filter((t) => leads(user, t, positions))
  const asLeader = user.admin ? undefined : led
  const direct = channels.filter((c) => c.direct)
  const channel = channels.find((c) => c.id === current) ?? shared.find((c) => c.type === 'text')
  const chatOpen = channel?.type === 'voice' && roomChat === channel.id
  // The conversation on screen, if any: its messages are read, not counted.
  const reading = channel?.type === 'text' || chatOpen ? channel?.id : undefined
  live.current = { callId, current: reading }
  useEffect(() => {
    const seen = () => { if (!document.hidden) setUnread((u) => (reading && u[reading] ? { ...u, [reading]: { count: 0, mentions: 0 } } : u)) }
    seen()
    document.addEventListener('visibilitychange', seen)
    return () => document.removeEventListener('visibilitychange', seen)
  }, [reading])
  /** Reading a room's chat doesn't need being in the call. */
  const showChat = (c: Channel) => {
    setFocus(null)
    setCurrent(c.id)
    setRoomChat(c.id)
    setMenu(false)
    if (narrow()) setPeople({ text: false, voice: false })
  }
  // Mentions and private messages also show on the browser tab.
  const waiting = channels.reduce((n, c) => n + ((c.direct ? unread[c.id]?.count : unread[c.id]?.mentions) ?? 0), 0)
  useEffect(() => { document.title = waiting ? `(${waiting}) useCord` : 'useCord' }, [waiting])
  const call = channels.find((c) => c.id === callId)
  const subscribe: Subscribe = useCallback((f) => { listeners.current.add(f); return () => { listeners.current.delete(f) } }, [])
  const leave = useCallback((message = '') => {
    setNotice(message)
    setCallId(null)
  }, [])
  const open = (c: Channel) => {
    setFocus(null)
    setCurrent(c.id)
    setMenu(false)
    if (narrow()) setPeople({ text: false, voice: false })
    if (c.type === 'voice') { setNotice(''); setCallId(c.id) }
  }
  const startCall = (c: Channel) => { open(c); setNotice(''); setCallId(c.id) }
  // A private conversation where the other person is waiting.
  const [ignored, setIgnored] = useState<string[]>([])
  const ringing = channels.find((c) => c.direct && c.id !== callId && presence.voice[c.peer!] === c.id && !ignored.includes(c.id))
  useEffect(() => { setIgnored((list) => list.filter((id) => channels.some((c) => c.id === id && presence.voice[c.peer!] === id))) }, [presence])
  useEffect(() => {
    if (!ringing || !document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return
    const note = new Notification(`${ringing.name} te está llamando`, { tag: 'call' + ringing.id })
    note.onclick = () => { window.focus(); note.close() }
    return () => note.close()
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
  const message = (m: Member) => attempt(async () => {
    const talk = await api<Channel>('/direct/' + m.id, { method: 'POST' })
    updateChannels([...known.current.filter((c) => c.id !== talk.id), talk])
    open(talk)
  })
  const temporaryRoom = () => attempt(async () => {
    const room = await api<Channel>('/channels', { method: 'POST', body: { name: `Sala de ${user.name}`.slice(0, 40), type: 'voice', temporary: true } })
    updateChannels([...known.current.filter((c) => c.id !== room.id), room])
    open(room)
  })

  const kind = channel?.type ?? 'text'
  const busiest = channels.filter((c) => c.type === 'voice').map((c) => ({ c, here: inside(c.id) })).sort((a, b) => b.here.length - a.here.length)[0]

  return (
    <div className={'home' + (menu ? ' menu-open' : '') + (people[kind] ? ' people-open' : '')}>
      <a className="skip" href="#content" onClick={(e) => { e.preventDefault(); document.getElementById('content')!.focus() }}>Saltar al contenido</a>
      <nav className="panel" aria-label="Canales">
        <div className="brand"><Logo size={36} /><h1>useCord</h1></div>
        <div className="tools">
          <button onClick={() => setSearching(true)}><Icon name="search" size={16} />Buscar</button>
          <button onClick={temporaryRoom}><Icon name="voice" size={16} />Sala temporal</button>
          {!!user.admin && <button onClick={() => setEditing({ kind: 'category' })}><Icon name="plus" size={16} />Categoría</button>}
          {!user.admin && !!led.length && <button onClick={() => setEditing({ kind: 'channel', categoryId: null })}><Icon name="plus" size={16} />Canal de equipo</button>}
        </div>
        <Sidebar categories={categories} channels={shared} admin={!!user.admin} current={channel?.id} callId={callId}
          unread={unread} inside={inside} onOpen={open} onChat={showChat} onLayout={reorder}
          onEdit={(c) => setEditing({ kind: 'channel', channel: c, categoryId: c.categoryId })}
          onAdd={(categoryId) => setEditing({ kind: 'channel', categoryId })}
          onEditCategory={(category) => setEditing({ kind: 'category', category })} />
        {!!direct.length && <section aria-label="Mensajes privados">
          <header><h2>Mensajes privados</h2></header>
          <ul>{direct.map((c) => (
            <li key={c.id}><div className={'channel' + (channel?.id === c.id ? ' active' : '')}>
              <button onClick={() => open(c)} aria-current={channel?.id === c.id ? 'page' : undefined}>
                <Avatar id={c.peer!} name={c.name} online={online.has(c.peer!)} />
                <span className="name">{c.name}</span>
                {!!unread[c.id]?.count && <b className="badge">{unread[c.id]!.count}</b>}
              </button>
            </div></li>
          ))}</ul>
        </section>}
        {alerts === 'default' && <button className="link" onClick={() => Notification.requestPermission().then(setAlerts)}>Activar avisos de menciones</button>}
        <footer>
          <button className="me" aria-label="Mi cuenta" title="Mi cuenta" onClick={() => setEditing({ kind: 'account' })}>
            <Avatar id={user.id} name={user.name} online={connected} />
            <span><strong>{user.name}</strong>{user.status && <small>{user.status}</small>}</span>
          </button>
          <button className="link" onClick={() => api('/logout', { method: 'POST' }).finally(onSignedOut)}>Salir</button></footer>
      </nav>
      <main className={'panel' + (chatOpen && callId === channel?.id ? ' with-chat' : '')} id="content" tabIndex={-1}>
        <div className="top">
          <button className="square menu" aria-label="Canales" onClick={() => setMenu(!menu)} aria-expanded={menu}><Icon name={menu ? 'close' : 'menu'} /></button>
          <h2>{channel?.name ?? 'Sin canales'}</h2>
          {!connected && <span className="status" role="status">Reconectando…</span>}
          {channel?.type === 'voice' && <button className="square room-chat" aria-label="Chat de la sala" title="Chat de la sala" aria-pressed={chatOpen}
            onClick={() => setRoomChat(chatOpen ? null : channel.id)}>
            <Icon name="chat" />{!!unread[channel.id]?.count && <b className="badge">{unread[channel.id]!.count}</b>}
          </button>}
          {!!channel?.direct && callId !== channel.id && <button className="square" aria-label="Llamar" title="Llamar" onClick={() => startCall(channel)}><Icon name="phone" /></button>}
          <button className="square" aria-label="Miembros" title="Miembros" aria-expanded={people[kind]}
            onClick={() => { setMenu(false); setPeople((p) => ({ ...p, [kind]: !p[kind] })) }}><Icon name="users" /></button>
        </div>
        {notice && <p className="notice" role="alert">{notice}<button className="icon" aria-label="Cerrar aviso" onClick={() => setNotice('')}><Icon name="close" size={16} /></button></p>}
        {channel && (channel.type === 'text' || chatOpen) && <Chat key={'chat' + channel.id} channel={channel} user={user} members={members} maxUpload={maxUpload} subscribe={subscribe}
          focus={focus?.channel === channel.id ? focus.message : undefined} />}
        {channel?.type === 'voice' && callId !== channel.id && (
          <div className="empty"><p>No estás en esta sala.</p><button className="primary" onClick={() => open(channel)}>Entrar</button></div>
        )}
        {callId && <Call key={'call' + callId} channelId={callId} name={call?.name ?? ''} visible={channel?.id === callId && !(chatOpen && narrow())} // On a phone the chat takes the screen.
          onShow={() => { setCurrent(callId); setRoomChat(null) }} onLeave={leave} moderate={!!call?.manage}
          rooms={shared.filter((c) => c.type === 'voice' && c.id !== callId && (user.admin || c.manage))} />}
      </main>
      {people[kind] && <aside aria-label="Miembros">
        {kind === 'text' && !!busiest?.here.length && (
          <section className="panel">
            <header><h2>En {busiest.c.name}</h2></header>
            <ul className="faces">{busiest.here.slice(0, 6).map((m) => (
              <li key={m.id} style={personStyle(m.id)}><span aria-hidden="true">{(m.name[0] ?? '?').toUpperCase()}</span><b>{m.name}</b></li>
            ))}</ul>
            {busiest.here.length > 6 && <p className="more">y {busiest.here.length - 6} más</p>}
          </section>
        )}
        <section className="panel grow">
          <header><h2>Miembros · {members.length}</h2>
            {!!user.admin && <button className="add" onClick={() => setEditing({ kind: 'teams' })}>Equipos</button>}
            {!!user.admin && <button className="add" onClick={() => setEditing({ kind: 'log' })}>Registro</button>}
            {!!user.admin && <button className="add" onClick={() => attempt(async () => {
              const { code } = await api<{ code: string }>('/invites', { method: 'POST', body: { uses: 25 } })
              setInvite(`${location.origin}/#invite=${code}`)
            })}><Icon name="plus" size={16} />Invitar</button>}
          </header>
          {invite && <div className="invite">
            <strong>Entra a useCord</strong>
            <small>Sirve para 25 personas durante 7 días.</small>
            <input readOnly value={invite} aria-label="Enlace de invitación" onFocus={(e) => e.target.select()} />
            <button onClick={() => navigator.clipboard.writeText(invite).then(() => setInvite(null), () => setNotice('Copia el enlace a mano.'))}>Copiar enlace</button>
          </div>}
          <ul>{[...members].sort((a, b) => Number(online.has(b.id)) - Number(online.has(a.id))).map((m) => {
            const room = channels.find((c) => c.id === presence.voice[m.id])
            return (
              <li key={m.id} className={'member' + (online.has(m.id) ? ' online' : '')}>
                <Avatar id={m.id} name={m.name} online={online.has(m.id)} />
                <span><strong>{m.name}</strong>{!!m.admin && <em>Admin</em>}
                  {roles.filter((r) => m.roles.includes(r.id)).map((r) => {
                    const position = positions.find((p) => p.id === m.positions[r.id])
                    return <em key={r.id}>{r.name}{position && ` · ${position.name}`}</em>
                  })}
                  <small>{room ? (room.direct ? 'En llamada' : `En ${room.name}`) : online.has(m.id) ? 'En línea' : 'Sin conexión'}</small>
                  {m.status && <small className="says">{m.status}</small>}</span>
                {m.id !== user.id && <button className="icon remove" aria-label={`Mensaje a ${m.name}`} title="Mensaje privado" onClick={() => message(m)}><Icon name="send" size={16} /></button>}
                {(!!user.admin || !!led.length) && <button className="icon remove" aria-label={`Gestionar a ${m.name}`} onClick={() => setEditing({ kind: 'member', member: m })}><Icon name="edit" size={16} /></button>}
                {!!user.admin && m.id !== user.id && <button className="icon remove" aria-label={`Expulsar a ${m.name}`} onClick={() => {
                  if (confirm(`¿Expulsar a ${m.name}? No podrá volver a entrar con esa cuenta.`)) attempt(() => api('/members/' + m.id, { method: 'DELETE' }))
                }}><Icon name="close" size={16} /></button>}
              </li>
            )
          })}</ul>
        </section>
      </aside>}
      {ringing && <IncomingCall from={ringing} onAnswer={() => startCall(ringing)} onIgnore={() => setIgnored((list) => [...list, ringing.id])} />}
      {searching && <Search channels={channels} onClose={() => setSearching(false)}
        onPick={(m) => { setSearching(false); setMenu(false); setCurrent(m.channelId); setRoomChat(m.channelId); setFocus({ channel: m.channelId, message: m.id }) }} />}
      {editing?.kind === 'channel' && <ChannelDialog channel={editing.channel} categoryId={editing.categoryId} categories={categories} roles={roles} led={asLeader}
        onMove={(id, categoryId) => api('/layout', { method: 'PUT', body: moveChannel(categories, known.current.filter((c) => !c.direct), id, categoryId) })}
        onClose={() => setEditing(null)} />}
      {editing?.kind === 'category' && <CategoryDialog category={editing.category} onClose={() => setEditing(null)} />}
      {editing?.kind === 'account' && <AccountDialog me={user} onClose={() => setEditing(null)} />}
      {editing?.kind === 'log' && <LogDialog onClose={() => setEditing(null)} />}
      {editing?.kind === 'teams' && <TeamsDialog roles={roles} positions={positions} onClose={() => setEditing(null)} />}
      {editing?.kind === 'member' && (user.admin
        ? <MemberDialog member={members.find((m) => m.id === editing.member.id) ?? editing.member} self={editing.member.id === user.id} roles={roles} positions={positions} onClose={() => setEditing(null)} />
        : <TeamMemberDialog member={members.find((m) => m.id === editing.member.id) ?? editing.member} roles={roles.filter((r) => led.includes(r.id))} positions={positions} onClose={() => setEditing(null)} />)}
    </div>
  )
}
