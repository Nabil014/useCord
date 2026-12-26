import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { api, size, upload } from './api.js'

const time = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' })

function Text({ children }) {
  return children.split(/(https?:\/\/[^\s<]+)/).map((part, i) =>
    i % 2 ? <a key={i} href={part} target="_blank" rel="noreferrer noopener">{part}</a> : part)
}

function File({ m }) {
  const url = '/api/files/' + m.fileId
  if (/^image\/(png|jpeg|gif|webp)$/.test(m.fileMime)) {
    return <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={m.fileName} loading="lazy" /></a>
  }
  if (/^video\/(mp4|webm)$/.test(m.fileMime)) return <video src={url} controls preload="metadata" />
  return <a className="file" href={url} download={m.fileName}>{m.fileName} <small>{size(m.fileSize)}</small></a>
}

export function Chat({ channel, user, maxUpload, subscribe }) {
  const [messages, setMessages] = useState(null)
  const [more, setMore] = useState(false)
  const [text, setText] = useState('')
  const [file, setFile] = useState(null)
  const [progress, setProgress] = useState(null)
  const [error, setError] = useState('')
  const box = useRef(null), atEnd = useRef(true), keep = useRef(null), picker = useRef(null)

  useEffect(() => {
    let gone = false
    const load = () => api(`/channels/${channel.id}/messages`).then((list) => {
      if (gone) return
      setMessages(list)
      setMore(list.length === 50)
    }, (e) => !gone && setError(e.message))
    load()
    const off = subscribe((e) => {
      if (e.t === 'reconnected') load()
      if (e.t === 'message' && e.message.channelId === channel.id) {
        setMessages((l) => (!l || l.some((m) => m.id === e.message.id) ? l : [...l, e.message]))
      }
      if (e.t === 'message-deleted') setMessages((l) => l?.filter((m) => m.id !== e.id) ?? l)
    })
    return () => { gone = true; off() }
  }, [channel.id])

  useLayoutEffect(() => {
    const el = box.current
    if (keep.current !== null) { el.scrollTop = el.scrollHeight - keep.current; keep.current = null }
    else if (atEnd.current) el.scrollTop = el.scrollHeight
  }, [messages])

  const older = async () => {
    try {
      const list = await api(`/channels/${channel.id}/messages?before=${messages[0].id}`)
      keep.current = box.current.scrollHeight - box.current.scrollTop
      setMessages((l) => [...list, ...l])
      setMore(list.length === 50)
    } catch (e) { setError(e.message) }
  }
  const choose = (f) => {
    if (!f) return
    if (f.size > maxUpload) return setError(`El archivo supera el límite de ${size(maxUpload)}.`)
    setError('')
    setFile(f)
  }
  const send = async (e) => {
    e?.preventDefault()
    if (progress !== null || (!text.trim() && !file)) return
    setError('')
    setProgress(0)
    try {
      const fileId = file ? (await upload(file, setProgress)).id : undefined
      await api(`/channels/${channel.id}/messages`, { method: 'POST', body: { text, fileId } })
      atEnd.current = true
      setText('')
      setFile(null)
    } catch (err) { setError(err.message) }
    setProgress(null)
  }

  return (
    <div className="chat" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); choose(e.dataTransfer.files[0]) }}>
      <div className="messages" ref={box} onScroll={(e) => {
        const el = e.currentTarget
        atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
      }} onLoadCapture={() => { if (atEnd.current) box.current.scrollTop = box.current.scrollHeight }}>
        {more && <button className="link" onClick={older}>Ver mensajes anteriores</button>}
        {messages?.length === 0 && <p className="empty">Aún no hay mensajes. Escribe el primero.</p>}
        {messages?.map((m, i) => {
          const prev = messages[i - 1]
          const same = prev?.userId === m.userId && m.created - prev.created < 300_000
          return (
            <article key={m.id} className={same ? 'same' : ''}>
              {!same && <h3>{m.author} <time>{time.format(m.created)}</time></h3>}
              {m.text && <p><Text>{m.text}</Text></p>}
              {m.fileId && <File m={m} />}
              {(m.userId === user.id || !!user.admin) && <button className="icon remove" aria-label="Borrar mensaje" onClick={() => {
                if (confirm('¿Borrar este mensaje?')) api('/messages/' + m.id, { method: 'DELETE' }).catch((e) => setError(e.message))
              }}>×</button>}
            </article>
          )
        })}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {file && <p className="attached">{file.name} · {size(file.size)}
        {progress === null ? <button className="icon" aria-label="Quitar archivo" onClick={() => setFile(null)}>×</button> : <progress value={progress} />}
      </p>}
      <form className="composer" onSubmit={send}>
        <button type="button" onClick={() => picker.current.click()}>Adjuntar</button>
        <input type="file" hidden ref={picker} onChange={(e) => { choose(e.target.files[0]); e.target.value = '' }} />
        <textarea value={text} rows={1} maxLength={4000} aria-label="Mensaje" placeholder={`Mensaje en ${channel.name}`}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => { if (e.clipboardData.files[0]) { e.preventDefault(); choose(e.clipboardData.files[0]) } }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) send(e) }} />
        <button className="primary" disabled={progress !== null || (!text.trim() && !file)}>Enviar</button>
      </form>
    </div>
  )
}
