// One message: its text, quote, attachment, reactions and what you can do with it.
import { lazy, Suspense, useContext, useEffect, useRef, useState } from 'react'
import { openBlock } from '../../../shared/code.ts'
import { LONG_MESSAGE, REACTIONS, type Message, type User } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import { hour, time } from '../../lib/dates.ts'
import { personStyle, ShowProfile } from '../../lib/people.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { Button, IconButton } from '../../ui/Button.tsx'
import { cn } from '../../ui/cn.ts'
import { box } from '../../ui/Field.tsx'
import { Icon } from '../../ui/Icon.tsx'
import { CallLine, Seen } from './Announcement.tsx'
import { Attachment, draw } from './MessageText.tsx'
import { Reactions, SUPER } from './Reactions.tsx'
import { formatKey } from './compose.ts'
import { format } from './format.ts'
import { lengthNote } from './messages.ts'

/** Its names and search words are only downloaded when someone opens it. */
const EmojiPicker = lazy(() => import('./emoji/EmojiPicker.tsx'))

const quote = 'quote mb-1 block max-w-full truncate text-left text-sm text-dim'
const mark = 'flex items-center gap-1 text-xs text-dim'
const act = 'size-8'

interface Props {
  m: Message; same: boolean; user: User; canDelete: boolean; canPin: boolean; canReply: boolean; readers: Record<string, number> | null; focused: boolean; nameOf: (id: string) => string
  onReply: () => void; onForward: () => void; onJump: (id: number) => void; onError: (e: unknown) => void
  /** It was unfolded or folded back. */
  onResize: () => void
}

export function MessageView({ m, same, user, canDelete, canPin, canReply, readers, focused, nameOf, onReply, onForward, onJump, onError, onResize }: Props) {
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
  const save = () => note?.over ? undefined : api('/messages/' + m.id, { method: 'PATCH', body: { text: draft } }).then(() => setDraft(null), onError)
  const full = !same || !!m.replyTo
  // The focus goes back to the message: its buttons stay at hand, and the keyboard goes on from here.
  const stopPicking = () => { setPicking(false); setChoosing(false); article.current?.focus({ preventScroll: true }) }
  const react = (emoji: string, big: boolean) => { stopPicking(); api(`/messages/${m.id}/reactions`, { method: 'POST', body: { emoji, super: big } }).catch(onError) }
  return (
    <article ref={article} id={'m' + m.id} tabIndex={-1} style={personStyle(m.userId)} className={cn(
      'group/message relative py-0.5 pr-12 pl-17 outline-offset-[-2px] hover:bg-hover focus-within:bg-hover max-md:pr-3.5 max-md:pl-15.5', full && 'mt-4',
      m.mentions.includes(user.id) && 'for-me bg-mention/40 hover:bg-mention/60 focus-within:bg-mention/60', focused && 'focused bg-high hover:bg-high focus-within:bg-high')}>
      {m.replyTo && <>
        <span aria-hidden="true" className="absolute top-2.5 left-9 h-3 w-7 rounded-tl-md border-t-2 border-l-2 border-field max-md:left-7.5" />
        {m.replyAuthor
          ? <button data-slot="button" type="button" className={quote} onClick={() => onJump(m.replyTo!)}><b className="font-semibold">{m.replyAuthor}</b> {m.replyText}</button>
          : <p className={quote}>Respuesta a un mensaje borrado</p>}
      </>}
      {/* The name is the button for the keyboard; the photo does the same for the pointer. */}
      {full && <button data-slot="button" type="button" className={cn('absolute top-1 left-4 max-md:left-3', m.replyTo && 'top-7')} tabIndex={-1} aria-hidden="true" onClick={() => show(m.userId)}><Avatar id={m.userId} name={nameOf(m.userId) || m.author} className="size-9.5 text-base" /></button>}
      {full && <h3 className="text-base font-semibold text-(--person-text)">{nameOf(m.userId) // Someone who was removed has no profile left.
        ? <button data-slot="button" type="button" className="rounded-sm text-left wrap-anywhere hover:underline pointer-coarse:min-w-11" title="Ver perfil" onClick={() => show(m.userId)}>{nameOf(m.userId)}</button>
        : m.author} <time className="ml-1" title={time.format(m.created)}>{hour.format(m.created)}</time></h3>}
      {m.forwardedFrom && <p className={mark}><Icon name="forward" size={13} />Reenviado de {m.forwardedFrom}</p>}
      {draft === null ? (m.text && <><div className={cn('text max-w-[90ch] wrap-anywhere whitespace-pre-wrap', long && !open && 'max-h-80 overflow-hidden mask-b-from-75%')} onFocus={long && !open ? toggle : undefined}>{draw(format(m.text, m.mentions.map(nameOf).filter(Boolean)))}
        {m.edited && <small title={time.format(m.edited)}> (editado)</small>}</div>
        {long && <button data-slot="button" type="button" className="min-h-8 rounded-sm font-semibold text-link hover:underline pointer-coarse:min-h-11" aria-expanded={open} onClick={toggle}>{open ? 'Ver menos' : 'Ver mensaje completo'}</button>}</>) : (
        <div className="my-1 flex flex-wrap gap-2">
          <textarea data-slot="input" className={cn(box, 'field-sizing-content h-auto max-h-[60dvh] min-h-16 basis-full resize-y py-2.5')} value={draft} autoFocus aria-label="Editar mensaje" aria-invalid={!!note?.over} aria-describedby={note ? `length-${m.id}` : undefined} onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (formatKey(e)) return
              if (e.key === 'Escape') setDraft(null)
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !openBlock(e.currentTarget.value.slice(0, e.currentTarget.selectionStart))) { e.preventDefault(); save() }
            }} />
          {note && <p id={`length-${m.id}`} className={cn('basis-full text-sm text-dim', note.over && 'text-bad')}>{note.text}</p>}
          <Button size="sm" look="primary" disabled={!!note?.over} onClick={save}>Guardar</Button>
          <Button size="sm" onClick={() => setDraft(null)}>Cancelar</Button>
        </div>
      )}
      {!!m.files.length && <div className="my-1.5 flex flex-wrap items-start gap-2">{m.files.map((f) => <Attachment key={f.id} file={f} several={m.files.length > 1} />)}</div>}
      {m.pinned && <p className={mark} title={`${m.pinnedBy ? `Fijado por ${m.pinnedBy}, ` : ''}${time.format(m.pinned)}`}><Icon name="pin" size={13} />Fijado</p>}
      {m.callId && <CallLine roomId={m.callId} created={m.created} />}
      {readers && <Seen m={m} readers={readers} me={user.id} />}
      <Reactions list={m.reactions} user={user} nameOf={nameOf} onReact={react} />
      {/* Under the pointer or with the focus inside. On a touch screen, after touching the message. */}
      <div className={cn('on-message absolute -top-4 right-4 z-1 flex rounded-lg border border-line bg-surface p-0.5 opacity-0 shadow-pop pointer-events-none',
        '[article:focus-within_&]:pointer-events-auto [article:focus-within_&]:opacity-100 [article:hover_&]:pointer-events-auto [article:hover_&]:opacity-100 pointer-coarse:-top-9',
        picking && 'pointer-events-auto opacity-100 pointer-coarse:max-w-[calc(100%-32px)] pointer-coarse:flex-wrap pointer-coarse:justify-end', picking && big && 'super')}>
        {picking ? <>
            <IconButton icon="spark" size={16} label="Superreacción" title="Superreacción: estalla en la pantalla de todos" aria-pressed={big} className={cn(act, SUPER)} onClick={() => setBig(!big)} />
            {REACTIONS.map((emoji) => <button data-slot="button" type="button" key={emoji} className="grid size-8 place-items-center rounded-md hover:bg-raised pointer-coarse:size-11" aria-label={`Reaccionar con ${emoji}`} onClick={() => react(emoji, big)}>{emoji}</button>)}
            <IconButton icon="plus" size={16} label="Más emojis" className={act} onClick={() => setChoosing(true)} />
            <IconButton icon="close" size={16} label="Cerrar reacciones" className={act} onClick={stopPicking} />
          </>
          : <>
            <IconButton icon="smile" size={16} label="Reaccionar" className={act} onClick={() => { setBig(false); setPicking(true) }} />
            {canReply && <IconButton icon="reply" size={16} label="Responder" className={act} onClick={onReply} />}
            <IconButton icon="forward" size={16} label="Reenviar" className={act} onClick={onForward} />
            {m.userId === user.id && !m.forwardedFrom && <IconButton icon="edit" size={16} label="Editar mensaje" title="Editar" className={act} onClick={() => setDraft(m.text)} />}
            {canPin && <IconButton icon="pin" size={16} label={m.pinned ? 'Desfijar mensaje' : 'Fijar mensaje'} title={m.pinned ? 'Desfijar' : 'Fijar'} aria-pressed={!!m.pinned} className={act}
              onClick={() => api(`/messages/${m.id}/pin`, { method: m.pinned ? 'DELETE' : 'PUT' }).catch(onError)} />}
            {canDelete && <IconButton icon="trash" size={16} label="Borrar mensaje" title="Borrar" className={cn(act, 'hover:text-bad')} onClick={() => {
              if (confirm('¿Borrar este mensaje?')) api('/messages/' + m.id, { method: 'DELETE' }).catch(onError)
            }} />}
          </>}
      </div>
      {choosing && <Suspense><EmojiPicker big={big} onBig={setBig} onPick={(emoji) => react(emoji, big)} onClose={stopPicking} /></Suspense>}
    </article>
  )
}
