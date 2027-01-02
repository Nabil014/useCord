import { Fragment, useEffect, useLayoutEffect, useRef, useState, type SyntheticEvent } from 'react'
import { openBlock } from '../../../shared/code.ts'
import { MAX_FILES, type Channel, type ClientEvent, type Member, type Message, type User } from '../../../shared/schema.ts'
import { api, messageOf, size, upload } from '../../lib/api.ts'
import type { AppEvent, Subscribe } from '../../lib/events.ts'
import { Button, IconButton } from '../../ui/Button.tsx'
import { cn } from '../../ui/cn.ts'
import { Icon } from '../../ui/Icon.tsx'
import { ErrorText } from '../../ui/Text.tsx'
import { useReaders } from './Announcement.tsx'
import { FormatBar } from './FormatBar.tsx'
import { Forward } from './Forward.tsx'
import { MessageView } from './Message.tsx'
import { Picked } from './Picked.tsx'
import { Pins } from './Pins.tsx'
import { formatKey, MOD } from './compose.ts'
import { sending as holdDraft, joined, onReturn, readDraft, saveDraft } from './drafts.ts'
import { change, changePins, lengthNote } from './messages.ts'
import { typingText, useSayTyping } from './typing.ts'

const day = new Intl.DateTimeFormat('es', { dateStyle: 'long' })

/** What goes between the messages and the box: a reply, a file on its way. */
const strip = 'mx-4 mb-1.5 flex items-center gap-2.5 rounded-lg border border-line bg-side px-3.5 py-2 text-sm wrap-anywhere max-md:mx-2.5'

interface Props {
  channel: Channel; channels: Channel[]; user: User; members: Member[]; maxUpload: number; subscribe: Subscribe
  /** A message to show, from a search result. */
  focus?: number | undefined
  tell: (e: ClientEvent) => void
  /** Who else is writing here. */
  typists: string[]
  /** A transcript of this chat is about to arrive. */
  preparing?: boolean
}

export function Chat({ channel, channels, user, members, maxUpload, subscribe, focus, tell, typists, preparing }: Props) {
  const [replying, setReplying] = useState<Message | null>(null)
  const [forwarding, setForwarding] = useState<Message | null>(null)
  // A new object each time, so that jumping again to the same message scrolls again.
  const [focused, setFocused] = useState(focus ? { id: focus } : undefined)
  const [people, setPeople] = useState<string[]>([])
  const [caret, setCaret] = useState(0)
  const [pick, setPick] = useState(0)
  const [dismissed, setDismissed] = useState(-1)
  const [selected, setSelected] = useState(false)
  // Kept on this device, so that Enter does the same in every channel.
  const [formats, setFormats] = useState(() => localStorage.getItem('formats') === '1')
  const keepFormats = (open: boolean) => { setFormats(open); localStorage.setItem('formats', open ? '1' : '') }
  const area = useRef<HTMLTextAreaElement>(null)
  const [messages, setMessages] = useState<Message[] | null>(null)
  const [pins, setPins] = useState<Message[]>([])
  const [more, setMore] = useState(false)
  const [text, setText] = useState(() => readDraft(user.id, channel.id))
  const [files, setFiles] = useState<File[]>([])
  /** The file being uploaded now, and which one it is. */
  const [sending, setSending] = useState<{ file: File; at: number; of: number } | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const chosen = useRef(files)
  chosen.current = files
  const box = useRef<HTMLDivElement>(null), atEnd = useRef(true), keep = useRef<number | null>(null), picker = useRef<HTMLInputElement>(null)

  useEffect(() => saveDraft(user.id, channel.id, text), [text])
  useEffect(() => onReturn(user.id, channel.id, (failed) => setText((next) => joined(failed, next))), [channel.id])

  const readers = useReaders(channel, subscribe), canWrite = channel.mode === 'open' || !!channel.manage
  const typing = useSayTyping(channel.id, tell)

  const path = `/channels/${channel.id}/messages`
  /** The latest ones, or a given message with what came before and after it. */
  const fetchFrom = async (id?: number) => {
    if (!id) return api<Message[]>(path).then((list) => ({ list, more: list.length === 50 }))
    const [before, since] = await Promise.all([api<Message[]>(`${path}?before=${id}`), api<Message[]>(`${path}?since=${id}`)])
    return { list: [...before, ...since], more: before.length === 50 }
  }
  const loads = useRef({ asked: 0, shown: 0, waiting: new Set<AppEvent[]>() })
  /** Shows what the server answers, plus what happened while it was on its way. A late answer never replaces a newer one. */
  const load = async (id?: number) => {
    const { current: all } = loads, turn = ++all.asked, meanwhile: AppEvent[] = []
    all.waiting.add(meanwhile)
    try {
      const [got, pinned] = await Promise.all([fetchFrom(id), api<Message[]>(`/channels/${channel.id}/pins`)])
      if (turn < all.shown) return
      all.shown = turn
      if (id) atEnd.current = false
      setMessages(meanwhile.reduce((list, e) => change(list, channel.id, e), got.list))
      setPins(meanwhile.reduce((list, e) => changePins(list, channel.id, e), pinned))
      setMore(got.more)
    } finally { all.waiting.delete(meanwhile) }
  }
  const show = (id: number) => { atEnd.current = false; setFocused({ id }) }
  const jump = async (id: number) => {
    if (messages?.some((m) => m.id === id)) return show(id)
    try {
      await load(id)
      show(id)
    } catch (e) { setError(messageOf(e)) }
  }
  useEffect(() => { if (focus) jump(focus) }, [focus])
  useEffect(() => {
    const el = focused && document.getElementById('m' + focused.id)
    // The middle of a message taller than the screen would be a confusing place to land.
    if (el) el.scrollIntoView({ block: el.offsetHeight > box.current!.clientHeight ? 'start' : 'center' })
  }, [focused, messages === null])

  useEffect(() => { api<string[]>(`/channels/${channel.id}/people`).then(setPeople, () => {}) }, [channel.id, members])

  // Seen on screen is read, also for your other devices.
  const last = messages?.at(-1)?.id
  useEffect(() => {
    const read = () => { if (last && !document.hidden) api(`/channels/${channel.id}/read`, { method: 'POST', body: { id: last } }).catch(() => {}) }
    read()
    document.addEventListener('visibilitychange', read)
    return () => document.removeEventListener('visibilitychange', read)
  }, [channel.id, last])

  useEffect(() => {
    let gone = false
    const reload = () => load(focus).catch((e) => !gone && setError(messageOf(e)))
    reload()
    const off = subscribe((e) => {
      if (e.t === 'reconnected') return void reload()
      for (const list of loads.current.waiting) list.push(e)
      setMessages((l) => l && change(l, channel.id, e))
      setPins((l) => changePins(l, channel.id, e))
    })
    return () => { gone = true; off() }
  }, [channel.id])

  useLayoutEffect(() => {
    const el = box.current!
    if (keep.current !== null) { el.scrollTop = el.scrollHeight - keep.current; keep.current = null }
    else if (atEnd.current) el.scrollTop = el.scrollHeight
  }, [messages])

  const track = () => {
    const el = box.current
    if (el) atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
  }
  const older = async () => {
    try {
      const list = await api<Message[]>(`/channels/${channel.id}/messages?before=${messages![0]!.id}`)
      keep.current = box.current!.scrollHeight - box.current!.scrollTop
      setMessages((l) => [...list, ...(l ?? [])])
      setMore(list.length === 50)
    } catch (e) { setError(messageOf(e)) }
  }
  /** Adds what fits; says what doesn't. */
  const choose = (list: Iterable<File>) => {
    const all = [...list]
    if (!all.length) return
    const small = all.filter((f) => f.size <= maxUpload), room = MAX_FILES - chosen.current.length
    const big = all.filter((f) => f.size > maxUpload).map((f) => f.name)
    setError([
      big.length && `${big.join(', ')}: supera el límite de ${size(maxUpload)}.`,
      small.length > room && `Un mensaje admite hasta ${MAX_FILES} archivos.`,
    ].filter(Boolean).join(' '))
    setFiles((now) => [...now, ...small].slice(0, MAX_FILES))
  }
  const note = lengthNote(text)
  const send = async (e?: SyntheticEvent) => {
    e?.preventDefault()
    if (progress !== null || note?.over || (!text.trim() && !files.length)) return
    setError('')
    setProgress(0)
    const giveBack = holdDraft(user.id, channel.id, text)
    // Empty the box right away, so what is written or attached meanwhile belongs to the next message.
    setText('')
    typing(false)
    setFiles([])
    let uploading = ''
    try {
      const fileIds: string[] = []
      for (const [at, file] of files.entries()) {
        uploading = file.name
        setSending({ file, at: at + 1, of: files.length })
        fileIds.push((await upload(file, (done) => setProgress((at + done) / files.length))).id)
      }
      uploading = ''
      await api(`/channels/${channel.id}/messages`, { method: 'POST', body: { text, fileIds, replyTo: replying?.id } })
      setReplying((r) => (r === replying ? null : r)) // Another one may have been picked meanwhile.
      atEnd.current = true
    } catch (err) {
      // Give everything back, before what was attached meanwhile. What no longer fits is named.
      giveBack()
      const all = [...files, ...chosen.current], left = all.slice(MAX_FILES).map((f) => f.name)
      setError((uploading && `${uploading}: `) + messageOf(err) + (left.length ? ` Vuelve a adjuntar ${left.join(', ')}.` : ''))
      setFiles(all.slice(0, MAX_FILES))
    }
    setSending(null)
    setProgress(null)
  }

  // The same rule as the server's.
  const canPin = !!channel.direct || !!channel.manage
  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? ''
  // "@" and what follows it, right before the cursor.
  const typed = /(?:^|\s)@([\p{L}\p{N}_.-]*)$/u.exec(text.slice(0, caret))
  const options = typed && dismissed !== typed.index ? [...people.filter((id) => id !== user.id).map(nameOf), 'todos']
    .filter((n) => n.toLowerCase().startsWith(typed[1]!.toLowerCase())).slice(0, 6) : []
  const chosenOption = Math.min(pick, options.length - 1)
  const mention = (name: string) => {
    const head = text.slice(0, caret - typed![1]!.length) + name + ' '
    setText(head + text.slice(caret))
    setCaret(head.length)
    setPick(0)
    requestAnimationFrame(() => { area.current?.focus(); area.current?.setSelectionRange(head.length, head.length) })
  }

  return (
    <div className="chat flex min-h-0 flex-1 flex-col bg-surface" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (canWrite) choose(e.dataTransfer.files) }}>
      <Pins pins={pins} canPin={canPin} onPick={jump} />
      <div className="messages flex flex-1 flex-col overflow-y-auto pt-3 pb-7 outline-offset-[-2px] [scrollbar-color:var(--high)_transparent] [scrollbar-width:thin] *:first:mt-auto" role="log" aria-label="Mensajes" tabIndex={0} ref={box} onScroll={track} onLoadCapture={() => { if (atEnd.current) box.current!.scrollTop = box.current!.scrollHeight }}>
        {more && <Button size="sm" className="mb-2 self-center" onClick={older}>Ver mensajes anteriores</Button>}
        {messages?.length === 0 && <div className="m-auto grid justify-items-center gap-2 p-6 text-center text-dim"><Icon name="chat" size={28} /><p>Aún no hay mensajes. Escribe el primero.</p></div>}
        {messages?.map((m, i) => {
          const prev = messages[i - 1]
          const newDay = !prev || day.format(prev.created) !== day.format(m.created)
          return <Fragment key={m.id}>
            {newDay && <p className="mx-4 mt-5 flex items-center gap-3 text-xs font-semibold text-dim before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line"><span>{day.format(m.created)}</span></p>}
            <MessageView m={m} same={!newDay && prev.userId === m.userId && m.created - prev.created < 300_000} user={user}
              canDelete={m.userId === user.id || (!!user.admin && !channel.direct)} canPin={canPin} canReply={canWrite} readers={readers} focused={focused?.id === m.id} nameOf={nameOf}
              onReply={() => { setReplying(m); area.current?.focus() }} onForward={() => setForwarding(m)} onJump={jump} onResize={track} onError={(e) => setError(messageOf(e))} />
          </Fragment>
        })}
      </div>
      {preparing && <p className={cn(strip, 'mb-6 font-semibold')} role="status"><span aria-hidden="true" className="size-3.5 shrink-0 rounded-full border-2 border-line border-t-link motion-safe:animate-spin" />Preparando la transcripción…</p>}
      {/* Its own room in the bottom padding of the messages: showing up neither moves them nor touches the last one. */}
      <div className="relative h-0"><p role="status" className="absolute inset-x-4 bottom-1 truncate text-sm leading-4 text-dim">{typingText(typists.map(nameOf).filter(Boolean))}</p></div>
      {forwarding && <Forward message={forwarding} channels={channels.filter((c) => c.id !== channel.id)} members={members.filter((m) => m.id !== user.id && m.id !== channel.peer)} onClose={() => setForwarding(null)} />}
      {replying && <p className={strip}><Icon name="reply" size={18} className="shrink-0" /><span className="min-w-0 flex-1">Respondiendo a <b className="font-semibold">{replying.author}</b>: {(replying.text || replying.files[0]?.name || '').slice(0, 80)}</span>
        <IconButton icon="close" size={16} label="Cancelar respuesta" className="size-8" onClick={() => setReplying(null)} />
      </p>}
      {!!options.length && <ul className="mx-4 mb-1.5 rounded-lg border border-line bg-surface p-1 shadow-pop max-md:mx-2.5" role="listbox" aria-label="Personas para mencionar">{options.map((n, i) => (
        <li key={n} role="option" aria-selected={i === chosenOption}>
          <button data-slot="button" type="button" className={cn('min-h-9 w-full rounded-md px-3 text-left font-semibold hover:bg-raised pointer-coarse:min-h-11', i === chosenOption && 'bg-high')} onMouseDown={(e) => { e.preventDefault(); mention(n) }}>@{n}</button>
        </li>
      ))}</ul>}
      <ErrorText className="mx-4 mb-1.5 max-md:mx-2.5">{error}</ErrorText>
      {sending && <p className={strip}><Icon name="file" size={18} className="shrink-0" /><span className="min-w-0 flex-1">{sending.of > 1 && `${sending.at} de ${sending.of} · `}{sending.file.name} · {size(sending.file.size)}</span><progress className="accent-live" aria-label={`Enviando ${sending.file.name}`} value={progress ?? 0} /></p>}
      {/* One row that slides, so ten files don't cover the chat. The next one peeking in says there are more. */}
      {!!files.length && <ul className="mx-4 mb-1.5 flex shrink-0 gap-2 overflow-x-auto pb-0.5 [scrollbar-width:thin] max-md:mx-2.5" aria-label="Archivos adjuntos">{files.map((f, at) => (
        <Picked key={`${at}-${f.name}-${f.lastModified}`} file={f} onRemove={() => setFiles((now) => now.filter((x) => x !== f))} />
      ))}</ul>}
      {note && <p id="length-note" className={cn('mx-4 mb-1.5 text-sm text-dim', note.over && 'font-medium text-bad')}>{note.text}</p>}
      {canWrite && /(?<![\p{L}\p{N}_])@todos(?![\p{L}\p{N}_])/iu.test(text) && people.length > 1 && <p role="status" className="mx-4 mb-1.5 text-sm text-dim max-md:mx-2.5">Avisará a {people.length - 1} {people.length === 2 ? 'persona' : 'personas'}.</p>}
      {!canWrite ? <p className="mx-4 mb-4 rounded-xl bg-raised px-4 py-3 text-dim max-md:mx-2.5 max-md:mb-2.5">En este canal solo escribe quien lo administra.</p> : <form className="relative mx-4 mb-4 flex flex-wrap items-end gap-1 rounded-xl border border-field bg-surface p-1.5 focus-within:border-focus focus-within:outline focus-within:outline-focus max-md:mx-2.5 max-md:mb-2.5" onSubmit={send}>
        {(formats || (selected && !!text)) && <FormatBar box={() => area.current} pinned={formats} />}
        <IconButton icon="plus" label="Adjuntar archivo" onClick={() => picker.current?.click()} />
        <input type="file" multiple hidden ref={picker} onChange={(e) => { choose(e.target.files ?? []); e.target.value = '' }} />
        <textarea data-slot="input" className="field-sizing-content max-h-45 min-h-9 min-w-0 flex-1 resize-none bg-transparent px-1.5 py-[7px] outline-none pointer-coarse:min-h-11 pointer-coarse:py-2.5" ref={area} value={text} rows={1} aria-label="Mensaje" aria-invalid={!!note?.over} aria-describedby={note ? 'length-note' : undefined} placeholder={`Mensaje ${channel.direct ? 'a' : 'en'} ${channel.name}`}
          onChange={(e) => { setText(e.target.value); typing(!!e.target.value.trim()); setCaret(e.target.selectionStart); setDismissed(-1) }}
          onSelect={(e) => { setCaret(e.currentTarget.selectionStart); setSelected(e.currentTarget.selectionStart !== e.currentTarget.selectionEnd) }}
          onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); choose(e.clipboardData.files) } }}
          onKeyDown={(e) => {
            if (options.length) {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                return setPick((chosenOption + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length)
              }
              if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); return mention(options[chosenOption]!) }
              if (e.key === 'Escape') return setDismissed(typed!.index)
            }
            if (formatKey(e, formats)) return
            if (e.key === 'Escape') setReplying(null)
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
            // With the formatting open one is composing: Enter breaks the line. ⌘/Ctrl+Enter always sends.
            if (e.metaKey || e.ctrlKey || (!e.shiftKey && !formats && !openBlock(text.slice(0, e.currentTarget.selectionStart)))) send(e)
          }} />
        <button data-slot="button" type="button" className="grid size-9 shrink-0 place-items-center rounded-md text-dim hover:bg-raised hover:text-ink aria-pressed:bg-mention aria-pressed:text-ink pointer-coarse:size-11" aria-label="Formato" title="Formato del texto" aria-pressed={formats} onClick={() => { keepFormats(!formats); area.current?.focus() }}><b aria-hidden="true">Aa</b></button>
        <IconButton type="submit" icon="send" label="Enviar" title={formats ? `Enviar (${MOD}Enter)` : 'Enviar'} disabled={progress !== null || !!note?.over || (!text.trim() && !files.length)}
          className="enabled:bg-accent enabled:text-on-accent enabled:hover:bg-accent/85 disabled:opacity-50" />
      </form>}
    </div>
  )
}
