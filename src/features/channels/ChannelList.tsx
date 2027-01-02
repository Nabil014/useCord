// Channels to write and rooms to talk, each in its collapsible categories, which administrators reorder by dragging.
import { useContext, useState, type DragEvent } from 'react'
import type { Category, Channel, Member, Unread } from '../../../shared/schema.ts'
import type { Live } from '../../lib/events.ts'
import { ShowProfile } from '../../lib/people.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { Badge } from '../../ui/Badge.tsx'
import { IconButton } from '../../ui/Button.tsx'
import { cn } from '../../ui/cn.ts'
import { Icon } from '../../ui/Icon.tsx'
import { RoomClock } from '../../ui/RoomClock.tsx'
import { TypingDots } from '../../ui/TypingDots.tsx'
import { moveCategory, moveChannel, type Layout } from './order.ts'

const closedBefore = (): string[] => { try { return JSON.parse(localStorage.collapsed ?? '[]') } catch { return [] } }

/** What you can do with a row: over its end, while you point at it. Without a pointer, always there. */
const actions = 'absolute right-0.5 flex rounded-md bg-raised opacity-0 group-hover/row:opacity-100 group-has-focus-visible/row:opacity-100 [@media(hover:none)]:static [@media(hover:none)]:bg-transparent [@media(hover:none)]:opacity-100'
const action = 'size-8 hover:bg-high'

interface Props {
  categories: Category[]; channels: Channel[]; admin: boolean
  /** Leads a team: an empty list still has a heading, to know where theirs would go. */
  leader: boolean; current: string | undefined; callId: string | null
  unread: Record<string, Unread>
  /** Who is writing, by channel, said in words. */
  writing: Record<string, string>
  /** Channels you silenced. */
  silenced: string[]; onMute: (c: Channel) => void
  inside: (channelId: string) => Member[]
  /** By person, only for the room you are in. */
  live: Record<string, Live>
  /** Microphone or sound off, or camera on, in any room you can see. */
  muted: string[]; deaf: string[]; cameras: string[]
  /** Each voice room's status, which whoever is inside can change. */
  topics: Record<string, string>; onTopic: (c: Channel) => void
  /** When each occupied room got its first person. */
  since: Record<string, number>
  onOpen: (c: Channel) => void; onChat: (c: Channel) => void; onEdit: (c: Channel) => void; onAdd: (type: Channel['type'], categoryId: string | null) => void
  onEditCategory: (g: Category) => void; onLayout: (layout: Layout) => void
}

export function ChannelList({ categories, channels, admin, leader, current, callId, unread, writing, silenced, onMute, inside, live, muted, deaf, cameras, topics, since, onTopic, onOpen, onChat, onEdit, onAdd, onEditCategory, onLayout }: Props) {
  const show = useContext(ShowProfile)
  const [closed, setClosed] = useState(closedBefore)
  const toggle = (id: string) => setClosed((list) => {
    const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
    localStorage.collapsed = JSON.stringify(next)
    return next
  })

  const drag = (kind: 'channel' | 'category', id: string) => admin ? {
    draggable: true,
    onDragStart: (e: DragEvent) => { e.stopPropagation(); e.dataTransfer.setData('text/' + kind, id) },
  } : {}
  const drop = (onDrop: (channel: string, category: string) => void) => admin ? {
    onDragOver: (e: DragEvent) => e.preventDefault(),
    onDrop: (e: DragEvent) => {
      e.preventDefault(); e.stopPropagation()
      onDrop(e.dataTransfer.getData('text/channel'), e.dataTransfer.getData('text/category'))
    },
  } : {}

  const row = (c: Channel, siblings: Channel[], i: number) => {
    const room = c.type === 'voice', here = room ? inside(c.id) : []
    const quiet = silenced.includes(c.id), open = current === c.id, waiting = !!unread[c.id]?.count && !quiet
    return (
      <li key={c.id} {...drag('channel', c.id)} {...drop((id) => { if (id && id !== c.id) onLayout(moveChannel(categories, channels, id, c.categoryId, c.id)) })}>
        <div data-silenced={quiet || undefined} className={cn('group/row relative flex items-center rounded-md transition-colors hover:bg-raised', open && 'bg-high hover:bg-high')}>
          <button data-slot="button" type="button" onClick={() => onOpen(c)} aria-current={open ? 'page' : undefined}
            className={cn('flex min-h-8.5 min-w-0 flex-1 items-center gap-2.5 rounded-md px-2 text-left font-medium text-dim pointer-coarse:min-h-11', (open || waiting || !!here.length) && 'font-semibold text-ink')}
            aria-keyshortcuts={admin ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
            onKeyDown={(e) => { // Reordering without a mouse.
              if (!admin || !e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
              e.preventDefault()
              const up = e.key === 'ArrowUp'
              if (up ? i === 0 : i === siblings.length - 1) return
              onLayout(moveChannel(categories, channels, c.id, c.categoryId, up ? siblings[i - 1]!.id : siblings[i + 2]?.id))
            }}>
            {room ? <span className="grid w-4.5 shrink-0 place-items-center"><i className={cn('size-2 rounded-full border-2 border-field', here.length && 'border-live bg-live')} /></span>
              : <Icon name={c.mode === 'announce' ? 'news' : 'hash'} size={18} />}
            <span className="truncate">{c.name}</span>
            {!!c.private && <><Icon name="lock" size={13} className="-ml-1 shrink-0 text-dim" /><span className="sr-only"> (privado)</span></>}
            {quiet && <Icon name="bellOff" size={13} className="-ml-1 shrink-0 text-dim" />}
            <span className="flex-1" />
            <TypingDots who={writing[c.id]} />
            <Badge unread={unread[c.id]} silenced={quiet} />
            {room && since[c.id] !== undefined && <RoomClock since={since[c.id]!} />}
          </button>
          {!c.guest && <div className={actions}>
            <IconButton icon={quiet ? 'bellOff' : 'bell'} size={16} className={cn(action, !open && '[@media(hover:none)]:hidden')} label={`Silenciar avisos de ${c.name}`} aria-pressed={quiet}
              title={quiet ? 'Silenciado: pulsa para volver a avisar' : 'Silenciar avisos'} onClick={() => onMute(c)} />
            {room && <IconButton icon="chat" size={16} className={action} label={`Abrir chat de ${c.name}`} title="Abrir chat" onClick={() => onChat(c)} />}
            {(admin || c.manage) && <IconButton icon="edit" size={16} className={cn(action, !open && '[@media(hover:none)]:hidden')} label={`Editar ${c.name}`} title="Editar" onClick={() => onEdit(c)} />}
          </div>}
        </div>
        {room && (callId === c.id
          ? <button data-slot="button" type="button" className="block w-full rounded-md py-1 pr-2 pl-9 text-left text-xs text-dim wrap-anywhere hover:text-ink pointer-coarse:min-h-11" aria-label={topics[c.id] ? `Cambiar estado: ${topics[c.id]}` : undefined} onClick={() => onTopic(c)}>{topics[c.id] ?? 'Poner estado'}</button>
          : topics[c.id] && <p className="pr-2 pb-1 pl-9 text-xs text-dim wrap-anywhere">{topics[c.id]}</p>)}
        {!!here.length && <ul className="mb-1.5" aria-label={`En ${c.name}`}>{here.map((m) => <PersonInside key={m.id} m={m} now={callId === c.id ? live[m.id] : undefined}
          camera={cameras.includes(m.id)} muted={muted.includes(m.id)} deaf={deaf.includes(m.id)} onShow={() => show(m.id)} />)}</ul>}
      </li>
    )
  }

  const part = (type: Channel['type']) => {
    const room = type === 'voice', what = room ? 'sala' : 'canal'
    const mine = channels.filter((c) => c.type === type)
    const loose = mine.filter((c) => !categories.some((g) => g.id === c.categoryId))
    // A category shows where it has something; an empty one, only to whoever can fill it.
    const shown = categories.filter((g) => mine.some((c) => c.categoryId === g.id) || (!room && admin && !channels.some((c) => c.categoryId === g.id)))
    if (!mine.length && !admin && !leader) return null
    return (
      <div className="pt-3">
        <section {...drop((id) => { if (id) onLayout(moveChannel(categories, channels, id, null)) })}>
          <header className="flex min-h-8 items-center justify-between pl-2 text-sm text-dim"><h2 className="font-semibold">{room ? 'Salas' : 'Canales'}</h2>
            {admin && <IconButton icon="plus" size={18} className="size-8" label={`Crear ${what} sin categoría`} title={`Crear ${what}`} onClick={() => onAdd(type, null)} />}</header>
          <ul className="grid gap-px">{loose.map((c, i) => row(c, loose, i))}</ul>
        </section>
        {shown.map((g) => {
          const all = mine.filter((c) => c.categoryId === g.id), key = room ? g.id + ':voice' : g.id
          const open = !closed.includes(key)
          // Collapsed still shows where you are, what is unread and who is talking.
          const list = open ? all : all.filter((c) => c.id === current || c.id === callId || unread[c.id]?.count || inside(c.id).length)
          const editable = admin && (!room || !channels.some((c) => c.categoryId === g.id && c.type === 'text'))
          return (
            <section key={g.id} aria-label={room ? `Salas de ${g.name}` : g.name} className="pt-1.5" {...drop((id, category) => {
              if (id) onLayout(moveChannel(categories, channels, id, g.id))
              else if (category && category !== g.id) onLayout(moveCategory(categories, channels, category, g.id))
            })}>
              <header className="group/row flex min-h-8 items-center justify-between" {...drag('category', g.id)}>
                <h3 className="min-w-0"><button data-slot="button" type="button" className="flex items-center gap-1.5 rounded-md px-2 py-1 text-left text-sm font-medium text-dim wrap-anywhere hover:text-ink pointer-coarse:min-h-11" aria-expanded={open} onClick={() => toggle(key)}>
                  <Icon name="down" size={14} className={open ? '' : '-rotate-90'} />{g.name}</button></h3>
                {admin && <span className="flex opacity-0 group-hover/row:opacity-100 group-has-focus-visible/row:opacity-100 [@media(hover:none)]:opacity-100">
                  {editable && <IconButton icon="edit" size={15} className="size-8" label={`Editar categoría ${g.name}`} onClick={() => onEditCategory(g)} />}
                  <IconButton icon="plus" size={18} className="size-8" label={`Crear ${what} en ${g.name}`} onClick={() => onAdd(type, g.id)} />
                </span>}
              </header>
              <ul className="grid gap-px">{list.map((c, i) => row(c, list, i))}</ul>
            </section>
          )
        })}
      </div>
    )
  }
  return <>{part('text')}{part('voice')}</>
}

/** Someone in a room: `now` is what your own call knows, which is faster than what the server tells. */
function PersonInside({ m, now, camera, muted, deaf, onShow }: { m: Member; now: Live | undefined; camera: boolean; muted: boolean; deaf: boolean; onShow: () => void }) {
  return (
    <li className={cn('flex min-h-8 items-center gap-2 pr-2 pl-9 text-sm font-medium text-dim', now?.speaking && 'speaking text-ink')}>
      <button data-slot="button" type="button" className="flex min-w-0 flex-1 items-center gap-2 rounded-md text-left hover:text-ink pointer-coarse:min-h-11" aria-label={`Ver perfil de ${m.name}`} onClick={onShow}>
        <span className={cn('tiny-face rounded-full', now?.speaking && 'ring-2 ring-live')}><Avatar id={m.id} name={m.name} /></span><span className="truncate">{m.name}</span>
      </button>
      {now?.sharing && <b className="rounded-sm bg-red px-1.5 text-xs font-bold text-white">En vivo</b>}
      {(now ? now.camera : camera) && <span role="img" aria-label="Cámara encendida" title="Cámara encendida"><Icon name="cam" size={15} /></span>}
      {(now ? now.muted : muted) && <span role="img" aria-label="Sin micro" title="Sin micro"><Icon name="micOff" size={15} /></span>}
      {deaf && <span role="img" aria-label="Ensordecido" title="Ensordecido"><Icon name="deaf" size={15} /></span>}
    </li>
  )
}
