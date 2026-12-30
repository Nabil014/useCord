// One message: its text, quote, attachment, reactions and what you can do with it.
import { Fragment, lazy, Suspense, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { openBlock } from '../shared/code.ts'
import { TRANSCRIPT_MIME } from '../shared/transcription.ts'
import { LONG_MESSAGE, REACTIONS } from '../shared/schema.ts'
import type { Attached, Message, Reaction, User } from '../shared/schema.ts'
import { api, size } from './api.ts'
import { burst } from './burst.ts'
import { formatKey } from './compose.ts'
import { format, type Block, type Inline } from './format.ts'
import { Icon } from './Icon.tsx'
import { lengthNote, newSupers } from './messages.ts'
import { Avatar, personStyle, ShowProfile } from './Person.tsx'
import { TranscriptCard } from './transcription/TranscriptCard.tsx'

/** Its names and search words are only downloaded when someone opens it. */
const EmojiPicker = lazy(() => import('./EmojiPicker.tsx'))

export const time = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' })
const hour = new Intl.DateTimeFormat('es', { timeStyle: 'short' })

function CodeBlock({ code, lang }: { code: string; lang?: string | undefined }) {
  const [copied, setCopied] = useState('')
  const copy = () => navigator.clipboard.writeText(code).then(() => 'Copiado', () => 'No se pudo copiar').then((result) => {
    setCopied(result)
    setTimeout(() => setCopied(''), 2000)
  })
  return (
    <div className="code">
      <div><span>{lang ?? 'código'}</span><button type="button" aria-label="Copiar código" onClick={copy}>{copied || 'Copiar'}</button></div>
      <pre tabIndex={0}><code>{code}</code></pre>
    </div>
  )
}

const TAGS = { bold: 'strong', italic: 'em', strike: 's' } as const

function inline(parts: Inline[]): ReactNode {
  return parts.map((part, i) => {
    if (typeof part === 'string') return part
    if ('children' in part) {
      const Tag = TAGS[part.kind]
      return <Tag key={i}>{inline(part.children)}</Tag>
    }
    if (part.kind === 'code') return <code key={i}>{part.text}</code>
    if (part.kind === 'mention') return <b key={i} className="mention">{part.text}</b>
    return <a key={i} href={part.text} target="_blank" rel="noreferrer noopener">{part.text}</a>
  })
}

function draw(blocks: Block[]): ReactNode {
  return blocks.map((block, i) => {
    if (block.kind === 'text') return <Fragment key={i}>{inline(block.children)}</Fragment>
    if (block.kind === 'code') return <CodeBlock key={i} code={block.text} lang={block.lang} />
    if (block.kind === 'quote') return <blockquote key={i}>{draw(block.children)}</blockquote>
    const items = block.items.map((item, n) => <li key={n}>{inline(item)}</li>)
    return block.start === null ? <ul key={i}>{items}</ul> : <ol key={i} start={block.start}>{items}</ol>
  })
}

function Attachment({ file }: { file: Attached }) {
  const url = '/api/files/' + file.id
  if (file.mime === TRANSCRIPT_MIME) return <TranscriptCard file={file} />
  if (/^image\/(png|jpeg|gif|webp)$/.test(file.mime)) {
    return <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={file.name} loading="lazy" /></a>
  }
  if (/^video\/(mp4|webm)$/.test(file.mime)) return <video src={url} controls preload="metadata" />
  return <a className="file" href={url} download={file.name}><Icon name="file" /><span>{file.name}</span> <small>{size(file.size)}</small></a>
}

function Reactions({ list, user, nameOf, onReact }: { list: Reaction[]; user: User; nameOf: (id: string) => string; onReact: (emoji: string, big: boolean) => void }) {
  const row = useRef<HTMLDivElement>(null)
  const before = useRef(list)
  useEffect(() => {
    const fresh = newSupers(before.current, list)
    before.current = list
    if (!fresh.length) return
    // Once the chat has finished moving to make room for it.
    const frame = requestAnimationFrame(() => {
      for (const button of row.current?.children ?? []) {
        const { emoji } = (button as HTMLElement).dataset
        if (emoji && fresh.includes(emoji)) burst(button, emoji)
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [list])
  const names = (ids: string[]) => ids.map(nameOf).filter(Boolean).join(', ')
  return (
    <div className="reactions" ref={row}>{list.map((r) => (
      <button key={r.emoji} data-emoji={r.emoji} className={r.supers.length ? 'super' : undefined} aria-pressed={r.users.includes(user.id)}
        title={names(r.users) + (r.supers.length ? `\nSuperreacción de ${names(r.supers)}` : '')}
        aria-label={`${r.emoji} ${r.users.length}${r.supers.length ? ', con superreacción' : ''}`}
        onClick={() => onReact(r.emoji, r.supers.includes(user.id))}>{r.emoji} {r.users.length}</button>
    ))}</div>
  )
}

interface Props {
  m: Message; same: boolean; user: User; canDelete: boolean; canPin: boolean; focused: boolean; nameOf: (id: string) => string
  onReply: () => void; onForward: () => void; onJump: (id: number) => void; onError: (e: unknown) => void
  /** It was unfolded or folded back. */
  onResize: () => void
}

export function MessageView({ m, same, user, canDelete, canPin, focused, nameOf, onReply, onForward, onJump, onError, onResize }: Props) {
  const [draft, setDraft] = useState<string | null>(null)
  const [unfolded, setUnfolded] = useState<boolean | null>(null)
  const article = useRef<HTMLElement>(null)
  const long = m.text.length > LONG_MESSAGE
  // Whoever jumps here from a search wants to see the match, which may be far down.
  const open = unfolded ?? focused
  useEffect(() => { if (focused) setUnfolded(null) }, [focused])
  const note = draft === null ? null : lengthNote(draft)
  const toggle = () => {
    setUnfolded(!open)
    requestAnimationFrame(() => {
      if (open) article.current?.scrollIntoView({ block: 'nearest' }) // Folding from the bottom would leave you further down the chat.
      onResize()
    })
  }
  const [picking, setPicking] = useState(false)
  const [big, setBig] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const show = useContext(ShowProfile)
  const react = (emoji: string, big: boolean) => { setPicking(false); setChoosing(false); api(`/messages/${m.id}/reactions`, { method: 'POST', body: { emoji, super: big } }).catch(onError) }
  const save = () => note?.over ? undefined : api('/messages/' + m.id, { method: 'PATCH', body: { text: draft } }).then(() => setDraft(null), onError)
  const full = !same || !!m.replyTo
  return (
    <article ref={article} id={'m' + m.id} tabIndex={-1} className={(full ? '' : 'same') + (m.mentions.includes(user.id) ? ' for-me' : '') + (focused ? ' focused' : '')} style={personStyle(m.userId)}>
      {m.replyTo && (m.replyAuthor
        ? <button className="quote" onClick={() => onJump(m.replyTo!)}><b>{m.replyAuthor}</b> {m.replyText}</button>
        : <p className="quote">Respuesta a un mensaje borrado</p>)}
      {/* The name is the button for the keyboard; the photo does the same for the pointer. */}
      {full && <button type="button" className="face" tabIndex={-1} aria-hidden="true" onClick={() => show(m.userId)}><Avatar id={m.userId} name={nameOf(m.userId) || m.author} /></button>}
      {full && <h3>{nameOf(m.userId) // Someone who was removed has no profile left.
        ? <button type="button" className="who" title="Ver perfil" onClick={() => show(m.userId)}>{nameOf(m.userId)}</button>
        : m.author} <time title={time.format(m.created)}>{hour.format(m.created)}</time></h3>}
      {m.forwardedFrom && <p className="forwarded"><Icon name="forward" size={13} />Reenviado de {m.forwardedFrom}</p>}
      {draft === null ? (m.text && <><div className={'text' + (long && !open ? ' folded' : '')} onFocus={long && !open ? toggle : undefined}>{draw(format(m.text, m.mentions.map(nameOf).filter(Boolean)))}
        {m.edited && <small title={time.format(m.edited)}> (editado)</small>}</div>
        {long && <button type="button" className="link unfold" aria-expanded={open} onClick={toggle}>{open ? 'Ver menos' : 'Ver mensaje completo'}</button>}</>) : (
        <div className="edit">
          <textarea value={draft} autoFocus aria-label="Editar mensaje" aria-invalid={!!note?.over} aria-describedby={note ? `length-${m.id}` : undefined} onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (formatKey(e)) return
              if (e.key === 'Escape') setDraft(null)
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !openBlock(e.currentTarget.value.slice(0, e.currentTarget.selectionStart))) { e.preventDefault(); save() }
            }} />
          {note && <p id={`length-${m.id}`} className={'length' + (note.over ? ' error' : '')}>{note.text}</p>}
          <button className="primary" disabled={!!note?.over} onClick={save}>Guardar</button>
          <button onClick={() => setDraft(null)}>Cancelar</button>
        </div>
      )}
      {!!m.files.length && <div className={'files' + (m.files.length > 1 ? ' several' : '')}>{m.files.map((f) => <Attachment key={f.id} file={f} />)}</div>}
      {m.pinned && <p className="pinned" title={`${m.pinnedBy ? `Fijado por ${m.pinnedBy}, ` : ''}${time.format(m.pinned)}`}><Icon name="pin" size={13} />Fijado</p>}
      <Reactions list={m.reactions} user={user} nameOf={nameOf} onReact={react} />
      <div className={'on-message' + (picking ? ' open' : '') + (picking && big ? ' super' : '')}>
        {picking ? <>
            <button className="icon big" aria-label="Superreacción" title="Superreacción: estalla en la pantalla de todos" aria-pressed={big} onClick={() => setBig(!big)}><Icon name="spark" size={16} /></button>
            {REACTIONS.map((emoji) => <button key={emoji} className="icon" aria-label={`Reaccionar con ${emoji}`} onClick={() => react(emoji, big)}>{emoji}</button>)}
            <button className="icon" aria-label="Más emojis" title="Más emojis" onClick={() => setChoosing(true)}><Icon name="plus" size={16} /></button>
          </>
          : <>
            <button className="icon" aria-label="Reaccionar" title="Reaccionar" onClick={() => { setBig(false); setPicking(true) }}><Icon name="smile" size={16} /></button>
            <button className="icon" aria-label="Responder" title="Responder" onClick={onReply}><Icon name="reply" size={16} /></button>
            <button className="icon" aria-label="Reenviar" title="Reenviar" onClick={onForward}><Icon name="forward" size={16} /></button>
            {m.userId === user.id && !m.forwardedFrom && <button className="icon" aria-label="Editar mensaje" title="Editar" onClick={() => setDraft(m.text)}><Icon name="edit" size={16} /></button>}
            {canPin && <button className="icon" aria-label={m.pinned ? 'Desfijar mensaje' : 'Fijar mensaje'} title={m.pinned ? 'Desfijar' : 'Fijar'} aria-pressed={!!m.pinned}
              onClick={() => api(`/messages/${m.id}/pin`, { method: m.pinned ? 'DELETE' : 'PUT' }).catch(onError)}><Icon name="pin" size={16} /></button>}
            {canDelete && <button className="icon" aria-label="Borrar mensaje" title="Borrar" onClick={() => {
              if (confirm('¿Borrar este mensaje?')) api('/messages/' + m.id, { method: 'DELETE' }).catch(onError)
            }}><Icon name="close" size={16} /></button>}
          </>}
        {picking && <button className="icon" aria-label="Cerrar reacciones" onClick={() => setPicking(false)}><Icon name="close" size={16} /></button>}
      </div>
      {choosing && <Suspense><EmojiPicker big={big} onBig={setBig} onPick={(emoji) => react(emoji, big)} onClose={() => { setChoosing(false); setPicking(false) }} /></Suspense>}
    </article>
  )
}
