import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Channel, ChannelType, Me, Presence, ServerEvent } from '../shared/schema.ts'
import { api, ApiError, messageOf } from './api.ts'
import { Call } from './Call.tsx'
import { Chat } from './Chat.tsx'
import { Icon, Logo } from './Icon.tsx'
import { Login } from './Login.tsx'
import { assignColors, Avatar, personStyle, Stack } from './Person.tsx'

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
  const { user, maxUpload } = initial
  const [channels, setChannels] = useState(initial.channels)
  const [members, setMembers] = useState(initial.members)
  const [presence, setPresence] = useState<Pick<Presence, 'online' | 'voice'>>({ online: [], voice: {} })
  const [current, setCurrent] = useState(initial.channels.find((c) => c.type === 'text')?.id)
  const [callId, setCallId] = useState<string | null>(null)
  const [unread, setUnread] = useState<Record<string, number>>({})
  const [connected, setConnected] = useState(false)
  const [notice, setNotice] = useState('')
  const [menu, setMenu] = useState(false)
  // A call needs the room, so the member list starts closed there and on small screens.
  const [people, setPeople] = useState(() => ({ text: !narrow(), voice: false }))
  const socket = useRef<WebSocket | null>(null)
  const listeners = useRef(new Set<(e: AppEvent) => void>())
  const live = useRef<{ callId: string | null; current: string | undefined }>({ callId: null, current: undefined })
  live.current = { callId, current }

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
          api<Me>('/me').then((m) => { setChannels(m.channels); setMembers(m.members) }).catch(() => {})
          for (const f of listeners.current) f({ t: 'reconnected' })
        }
        opened = true
      }
      ws.onmessage = ({ data }) => {
        const e = JSON.parse(data) as ServerEvent
        if (e.t === 'channels') setChannels(e.channels)
        if (e.t === 'members') setMembers(e.members)
        if (e.t === 'presence') setPresence(e)
        if (e.t === 'message' && (e.message.channelId !== live.current.current || document.hidden) && e.message.userId !== user.id) {
          setUnread((u) => ({ ...u, [e.message.channelId]: (u[e.message.channelId] ?? 0) + 1 }))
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

  useEffect(() => {
    const seen = () => { if (!document.hidden) setUnread((u) => (current && u[current] ? { ...u, [current]: 0 } : u)) }
    seen()
    document.addEventListener('visibilitychange', seen)
    return () => document.removeEventListener('visibilitychange', seen)
  }, [current])

  const channel = channels.find((c) => c.id === current) ?? channels.find((c) => c.type === 'text')
  const call = channels.find((c) => c.id === callId)
  const subscribe: Subscribe = useCallback((f) => { listeners.current.add(f); return () => { listeners.current.delete(f) } }, [])
  const leave = useCallback((message = '') => {
    setNotice(message)
    setCallId(null)
  }, [])
  const open = (c: Channel) => {
    setCurrent(c.id)
    setMenu(false)
    if (narrow()) setPeople({ text: false, voice: false })
    if (c.type === 'voice') { setNotice(''); setCallId(c.id) }
  }
  const attempt = async (work: () => Promise<unknown>) => { try { await work() } catch (e) { setNotice(messageOf(e)) } }

  const [creating, setCreating] = useState<ChannelType | null>(null)
  const [invite, setInvite] = useState<string | null>(null)
  const inside = (id: string) => members.filter((m) => presence.voice[m.id] === id)
  const online = new Set(presence.online)
  useMemo(() => assignColors(members.map((m) => m.id)), [members])

  const list = (type: ChannelType, title: string) => (
    <section>
      <header><h2>{title}</h2>
        {!!user.admin && <button className="icon" aria-label={`Crear canal en ${title}`} onClick={() => setCreating(creating === type ? null : type)}><Icon name="plus" size={18} /></button>}
      </header>
      {creating === type && (
        <form onSubmit={(e) => {
          e.preventDefault()
          const name = new FormData(e.currentTarget).get('name')
          attempt(async () => { await api('/channels', { method: 'POST', body: { name, type } }); setCreating(null) })
        }}><input name="name" placeholder="Nombre del canal" aria-label="Nombre del canal" maxLength={40} required autoFocus /></form>
      )}
      <ul>{channels.filter((c) => c.type === type).map((c) => {
        const here = type === 'voice' ? inside(c.id) : []
        return (
          <li key={c.id}>
            <div className={'channel' + (channel?.id === c.id ? ' active' : '') + (here.length ? ' live' : '')}>
              <button onClick={() => open(c)} aria-current={channel?.id === c.id ? 'page' : undefined}>
                <Icon name={type === 'text' ? 'hash' : 'voice'} size={18} />
                <span className="name">{c.name}</span>
                {!!unread[c.id] && <b className="badge">{unread[c.id]}</b>}
                {!!here.length && <>
                  <span className="count">{here.length} dentro</span>
                  <Stack people={here} />
                  <span className="go">{callId === c.id ? 'Estás dentro' : 'Unirme'}</span>
                </>}
              </button>
              {!!user.admin && <button className="icon remove" aria-label={`Borrar ${c.name}`} onClick={() => {
                if (confirm(`¿Borrar "${c.name}" con todo su contenido? No se puede deshacer.`)) attempt(() => api('/channels/' + c.id, { method: 'DELETE' }))
              }}><Icon name="close" size={16} /></button>}
            </div>
          </li>
        )
      })}</ul>
    </section>
  )

  const kind = channel?.type ?? 'text'
  const busiest = channels.filter((c) => c.type === 'voice').map((c) => ({ c, here: inside(c.id) })).sort((a, b) => b.here.length - a.here.length)[0]

  return (
    <div className={'home' + (menu ? ' menu-open' : '') + (people[kind] ? ' people-open' : '')}>
      <nav className="panel" aria-label="Canales">
        <div className="brand"><Logo size={36} /><h1>useCord</h1></div>
        {list('voice', 'Voz y video')}
        {list('text', 'Texto')}
        <footer><Avatar id={user.id} name={user.name} online={connected} /><strong>{user.name}</strong>
          <button className="link" onClick={() => api('/logout', { method: 'POST' }).finally(onSignedOut)}>Salir</button></footer>
      </nav>
      <main className="panel">
        <div className="top">
          <button className="square menu" aria-label="Canales" onClick={() => setMenu(!menu)} aria-expanded={menu}><Icon name={menu ? 'close' : 'menu'} /></button>
          <h2>{channel?.name ?? 'Sin canales'}</h2>
          {!connected && <span className="status" role="status">Reconectando…</span>}
          <button className="square" aria-label="Miembros" title="Miembros" aria-expanded={people[kind]}
            onClick={() => { setMenu(false); setPeople((p) => ({ ...p, [kind]: !p[kind] })) }}><Icon name="users" /></button>
        </div>
        {notice && <p className="notice" role="alert">{notice}<button className="icon" aria-label="Cerrar aviso" onClick={() => setNotice('')}><Icon name="close" size={16} /></button></p>}
        {channel?.type === 'text' && <Chat key={channel.id} channel={channel} user={user} maxUpload={maxUpload} subscribe={subscribe} />}
        {channel?.type === 'voice' && callId !== channel.id && (
          <div className="empty"><p>No estás en esta sala.</p><button className="primary" onClick={() => open(channel)}>Entrar</button></div>
        )}
        {callId && <Call key={callId} channelId={callId} name={call?.name ?? ''} visible={channel?.id === callId}
          onShow={() => setCurrent(callId)} onLeave={leave} />}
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
          <header><h2>Equipo · {members.length}</h2>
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
                  <small>{room ? `En ${room.name}` : online.has(m.id) ? 'En línea' : 'Sin conexión'}</small></span>
                {!!user.admin && m.id !== user.id && <button className="icon remove" aria-label={`Expulsar a ${m.name}`} onClick={() => {
                  if (confirm(`¿Expulsar a ${m.name}? No podrá volver a entrar con esa cuenta.`)) attempt(() => api('/members/' + m.id, { method: 'DELETE' }))
                }}><Icon name="close" size={16} /></button>}
              </li>
            )
          })}</ul>
        </section>
      </aside>}
    </div>
  )
}
