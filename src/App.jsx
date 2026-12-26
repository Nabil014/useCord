import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import { Call } from './Call.jsx'
import { Chat } from './Chat.jsx'
import { Login } from './Login.jsx'

export function App() {
  const [me, setMe] = useState(undefined) // undefined: loading, null: signed out
  const [failed, setFailed] = useState('')
  const load = useCallback(() => {
    setFailed('')
    api('/me').then(setMe, (e) => (e.status === 401 ? setMe(null) : setFailed(e.message)))
  }, [])
  useEffect(load, [load])
  if (failed) return <main className="login"><div><p>{failed}</p><button className="primary" onClick={load}>Reintentar</button></div></main>
  if (me === undefined) return null
  if (!me) return <Login onDone={load} />
  return <Home key={me.user.id} initial={me} onSignedOut={() => setMe(null)} />
}

function Home({ initial, onSignedOut }) {
  const { user, maxUpload } = initial
  const [channels, setChannels] = useState(initial.channels)
  const [members, setMembers] = useState(initial.members)
  const [presence, setPresence] = useState({ online: [], voice: {} })
  const [current, setCurrent] = useState(initial.channels.find((c) => c.type === 'text')?.id)
  const [callId, setCallId] = useState(null)
  const [unread, setUnread] = useState({})
  const [connected, setConnected] = useState(false)
  const [notice, setNotice] = useState('')
  const [menu, setMenu] = useState(false)
  const socket = useRef(null)
  const listeners = useRef(new Set())
  const live = useRef({})
  live.current = { callId, current }

  useEffect(() => {
    let stopped = false, retry = 0, timer, opened = false
    const connect = () => {
      const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`)
      socket.current = ws
      ws.onopen = () => {
        retry = 0
        setConnected(true)
        ws.send(JSON.stringify({ t: 'voice', channelId: live.current.callId }))
        if (opened) {
          api('/me').then((m) => { setChannels(m.channels); setMembers(m.members) }).catch(() => {})
          for (const f of listeners.current) f({ t: 'reconnected' })
        }
        opened = true
      }
      ws.onmessage = ({ data }) => {
        const e = JSON.parse(data)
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
        try { await api('/me') } catch (e) { if (e.status === 401) return onSignedOut() }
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
    const seen = () => { if (!document.hidden) setUnread((u) => (u[current] ? { ...u, [current]: 0 } : u)) }
    seen()
    document.addEventListener('visibilitychange', seen)
    return () => document.removeEventListener('visibilitychange', seen)
  }, [current])

  const channel = channels.find((c) => c.id === current) ?? channels.find((c) => c.type === 'text')
  const call = channels.find((c) => c.id === callId)
  const subscribe = useCallback((f) => { listeners.current.add(f); return () => listeners.current.delete(f) }, [])
  const leave = useCallback((message = '') => {
    setNotice(message)
    setCallId(null)
  }, [])
  const open = (c) => {
    setCurrent(c.id)
    setMenu(false)
    if (c.type === 'voice') { setNotice(''); setCallId(c.id) }
  }
  const attempt = async (work) => { try { await work() } catch (e) { setNotice(e.message) } }

  const [creating, setCreating] = useState(null)
  const [invite, setInvite] = useState(null)
  const nameOf = (id) => members.find((m) => m.id === id)?.name
  const online = new Set(presence.online)

  const list = (type, title) => (
    <section>
      <header><h2>{title}</h2>
        {!!user.admin && <button className="icon" aria-label={`Crear canal en ${title}`} onClick={() => setCreating(creating === type ? null : type)}>+</button>}
      </header>
      {creating === type && (
        <form onSubmit={(e) => {
          e.preventDefault()
          const name = new FormData(e.target).get('name')
          attempt(async () => { await api('/channels', { method: 'POST', body: { name, type } }); setCreating(null) })
        }}><input name="name" placeholder="Nombre del canal" aria-label="Nombre del canal" maxLength={40} required autoFocus /></form>
      )}
      <ul>{channels.filter((c) => c.type === type).map((c) => {
        const inside = Object.entries(presence.voice).filter(([, id]) => id === c.id).map(([id]) => nameOf(id)).filter(Boolean)
        return (
          <li key={c.id}>
            <div className={'channel' + (channel?.id === c.id ? ' active' : '')}>
              <button onClick={() => open(c)} aria-current={channel?.id === c.id ? 'page' : undefined}>
                <span className="kind" aria-hidden="true">{type === 'text' ? '#' : '◉'}</span>
                <span className="name">{c.name}</span>
                {!!unread[c.id] && <b className="badge">{unread[c.id]}</b>}
                {type === 'voice' && !!inside.length && <small>{inside.length}/100</small>}
              </button>
              {!!user.admin && <button className="icon remove" aria-label={`Borrar ${c.name}`} onClick={() => {
                if (confirm(`¿Borrar "${c.name}" con todo su contenido? No se puede deshacer.`)) attempt(() => api('/channels/' + c.id, { method: 'DELETE' }))
              }}>×</button>}
            </div>
            {!!inside.length && <p className="inside">{inside.slice(0, 8).join(', ')}{inside.length > 8 && ` y ${inside.length - 8} más`}</p>}
          </li>
        )
      })}</ul>
    </section>
  )

  return (
    <div className={'home' + (menu ? ' menu-open' : '')}>
      <nav aria-label="Canales">
        <h1>useCord</h1>
        {list('text', 'Texto')}
        {list('voice', 'Voz y video')}
        <section>
          <header><h2>Miembros · {members.length}</h2>
            {!!user.admin && <button className="link" onClick={() => attempt(async () => {
              const { code } = await api('/invites', { method: 'POST', body: { uses: 25 } })
              setInvite(`${location.origin}/#invite=${code}`)
            })}>Invitar</button>}
          </header>
          {invite && <div className="invite">
            <input readOnly value={invite} aria-label="Enlace de invitación" onFocus={(e) => e.target.select()} />
            <button onClick={() => navigator.clipboard.writeText(invite).then(() => setInvite(null), () => setNotice('Copia el enlace a mano.'))}>Copiar</button>
            <small>Sirve para 25 personas durante 7 días.</small>
          </div>}
          <ul>{[...members].sort((a, b) => online.has(b.id) - online.has(a.id)).map((m) => (
            <li key={m.id} className={'member' + (online.has(m.id) ? ' online' : '')}>
              <span>{m.name}{!!m.admin && <small> admin</small>}</span>
              {!!user.admin && m.id !== user.id && <button className="icon remove" aria-label={`Expulsar a ${m.name}`} onClick={() => {
                if (confirm(`¿Expulsar a ${m.name}? No podrá volver a entrar con esa cuenta.`)) attempt(() => api('/members/' + m.id, { method: 'DELETE' }))
              }}>×</button>}
            </li>
          ))}</ul>
        </section>
        <footer><span>{user.name}</span><button className="link" onClick={() => api('/logout', { method: 'POST' }).finally(onSignedOut)}>Salir</button></footer>
      </nav>
      <main>
        <div className="top">
          <button className="menu" onClick={() => setMenu(!menu)} aria-expanded={menu}>Canales</button>
          <h2>{channel?.name ?? 'Sin canales'}</h2>
          {!connected && <span className="status" role="status">Reconectando…</span>}
        </div>
        {notice && <p className="notice" role="alert">{notice}<button className="icon" aria-label="Cerrar aviso" onClick={() => setNotice('')}>×</button></p>}
        {channel?.type === 'text' && <Chat key={channel.id} channel={channel} user={user} maxUpload={maxUpload} subscribe={subscribe} />}
        {channel?.type === 'voice' && callId !== channel.id && (
          <div className="empty"><p>No estás en esta sala.</p><button className="primary" onClick={() => open(channel)}>Entrar</button></div>
        )}
        {callId && <Call key={callId} channelId={callId} name={call?.name ?? ''} visible={channel?.id === callId}
          onShow={() => setCurrent(callId)} onLeave={leave} />}
      </main>
    </div>
  )
}
