import { useEffect, useLayoutEffect, useRef, useState, type SyntheticEvent } from 'react'
import type { Channel, Message, User } from '../shared/schema.ts'
import { api, messageOf, size, upload } from './api.ts'
import type { Subscribe } from './App.tsx'
import { Icon } from './Icon.tsx'
import { Avatar, personStyle } from './Person.tsx'

const time = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' })

function Text({ children }: { children: string }) {
  return children.split(/(https?:\/\/[^\s<]+)/).map((part, i) =>
    i % 2 ? <a key={i} href={part} target="_blank" rel="noreferrer noopener">{part}</a> : part)
}

function Attachment({ m }: { m: Message }) {
  const url = '/api/files/' + m.fileId
  if (/^image\/(png|jpeg|gif|webp)$/.test(m.fileMime ?? '')) {
    return <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={m.fileName ?? ''} loading="lazy" /></a>
  }
  if (/^video\/(mp4|webm)$/.test(m.fileMime ?? '')) return <video src={url} controls preload="metadata" />
  return <a className="file" href={url} download={m.fileName ?? true}><Icon name="file" /><span>{m.fileName}</span> <small>{size(m.fileSize ?? 0)}</small></a>
}

export function Chat({ channel, user, maxUpload, subscribe }: { channel: Channel; user: User; maxUpload: number; subscribe: Subscribe }) {
  const [messages, setMessages] = useState<Message[] | null>(null)
  const [more, setMore] = useState(false)
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [sending, setSending] = useState<File | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const chosen = useRef(file)
  chosen.current = file
  const box = useRef<HTMLDivElement>(null), atEnd = useRef(true), keep = useRef<number | null>(null), picker = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let gone = false
    const load = () => api<Message[]>(`/channels/${channel.id}/messages`).then((list) => {
      if (gone) return
      setMessages(list)
      setMore(list.length === 50)
    }, (e) => !gone && setError(messageOf(e)))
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
    const el = box.current!
    if (keep.current !== null) { el.scrollTop = el.scrollHeight - keep.current; keep.current = null }
    else if (atEnd.current) el.scrollTop = el.scrollHeight
  }, [messages])

  const older = async () => {
    try {
      const list = await api<Message[]>(`/channels/${channel.id}/messages?before=${messages![0]!.id}`)
      keep.current = box.current!.scrollHeight - box.current!.scrollTop
      setMessages((l) => [...list, ...(l ?? [])])
      setMore(list.length === 50)
    } catch (e) { setError(messageOf(e)) }
  }
  const choose = (f: File | undefined) => {
    if (!f) return
    if (f.size > maxUpload) return setError(`El archivo supera el límite de ${size(maxUpload)}.`)
    setError('')
    setFile(f)
  }
  const send = async (e?: SyntheticEvent) => {
    e?.preventDefault()
    if (progress !== null || (!text.trim() && !file)) return
    setError('')
    setProgress(0)
    // Empty the box right away, so what is written or attached meanwhile belongs to the next message.
    setText('')
    setFile(null)
    setSending(file)
    try {
      const fileId = file ? (await upload(file, setProgress)).id : undefined
      await api(`/channels/${channel.id}/messages`, { method: 'POST', body: { text, fileId } })
      atEnd.current = true
    } catch (err) {
      // Give it back. There is room for one file only, so a newer one stays and the old one is named.
      setText((next) => [text, next].filter(Boolean).join('\n'))
      setError(messageOf(err) + (file && chosen.current ? ` Vuelve a adjuntar ${file.name}.` : ''))
      setFile((next) => next ?? file)
    }
    setSending(null)
    setProgress(null)
  }

  return (
    <div className="chat" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); choose(e.dataTransfer.files[0]) }}>
      <div className="messages" ref={box} onScroll={(e) => {
        const el = e.currentTarget
        atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
      }} onLoadCapture={() => { if (atEnd.current) box.current!.scrollTop = box.current!.scrollHeight }}>
        {more && <button className="link" onClick={older}>Ver mensajes anteriores</button>}
        {messages?.length === 0 && <p className="empty">Aún no hay mensajes. Escribe el primero.</p>}
        {messages?.map((m, i) => {
          const prev = messages[i - 1]
          const same = prev?.userId === m.userId && m.created - prev.created < 300_000
          return (
            <article key={m.id} className={same ? 'same' : ''} style={personStyle(m.userId)}>
              {!same && <Avatar id={m.userId} name={m.author} />}
              {!same && <h3>{m.author} <time>{time.format(m.created)}</time></h3>}
              {m.text && <p><Text>{m.text}</Text></p>}
              {m.fileId && <Attachment m={m} />}
              {(m.userId === user.id || !!user.admin) && <button className="icon remove" aria-label="Borrar mensaje" onClick={() => {
                if (confirm('¿Borrar este mensaje?')) api('/messages/' + m.id, { method: 'DELETE' }).catch((e) => setError(messageOf(e)))
              }}><Icon name="close" size={16} /></button>}
            </article>
          )
        })}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {sending && <p className="attached"><Icon name="file" /><span>{sending.name} · {size(sending.size)}</span><progress aria-label={`Enviando ${sending.name}`} value={progress ?? 0} /></p>}
      {file && <p className="attached"><Icon name="file" /><span>{file.name} · {size(file.size)}</span>
        <button className="icon" aria-label="Quitar archivo" onClick={() => setFile(null)}><Icon name="close" size={16} /></button>
      </p>}
      <form className="composer" onSubmit={send}>
        <button type="button" className="square" aria-label="Adjuntar archivo" title="Adjuntar archivo" onClick={() => picker.current?.click()}><Icon name="plus" /></button>
        <input type="file" hidden ref={picker} onChange={(e) => { choose(e.target.files?.[0]); e.target.value = '' }} />
        <textarea value={text} rows={1} maxLength={4000} aria-label="Mensaje" placeholder={`Mensaje en ${channel.name}`}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => { if (e.clipboardData.files[0]) { e.preventDefault(); choose(e.clipboardData.files[0]) } }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) send(e) }} />
        <button className="primary square" aria-label="Enviar" title="Enviar" disabled={progress !== null || (!text.trim() && !file)}><Icon name="send" size={22} /></button>
      </form>
    </div>
  )
}
