// The channel list: collapsible categories that mix text and voice, which administrators reorder by dragging.
import { useContext, useEffect, useState, type DragEvent } from 'react'
import type { Category, Channel, Member, Unread } from '../shared/schema.ts'
import { Icon } from './Icon.tsx'
import { Avatar, ShowProfile } from './Person.tsx'
import { TypingDots } from './TypingDots.tsx'

/** What the call you are in knows about each person. */
export interface Live { muted: boolean; camera: boolean; speaking: boolean; sharing: boolean }

const closedBefore = (): string[] => { try { return JSON.parse(localStorage.collapsed ?? '[]') } catch { return [] } }

/** How long a room has had someone in it. */
export function RoomClock({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(timer)
  }, [])
  const minutes = Math.max(0, Math.floor((now - since) / 60_000))
  const text = minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`
  return <span className="clock" title="Tiempo con gente en la sala">{text}</span>
}

export interface Layout { categories: string[]; channels: { id: string; categoryId: string | null }[] }
/** The whole order after putting one channel before another, or at the end of a category. */
export function moveChannel(categories: Category[], channels: Channel[], id: string, categoryId: string | null, before?: string): Layout {
  const rest = channels.filter((c) => c.id !== id).map((c) => ({ id: c.id, categoryId: c.categoryId }))
  const at = before ? rest.findIndex((c) => c.id === before) : rest.length
  rest.splice(at < 0 ? rest.length : at, 0, { id, categoryId })
  return { categories: categories.map((g) => g.id), channels: rest }
}
export function moveCategory(categories: Category[], channels: Channel[], id: string, before: string): Layout {
  const ids = categories.map((g) => g.id).filter((g) => g !== id)
  ids.splice(ids.indexOf(before), 0, id)
  return { categories: ids, channels: channels.map((c) => ({ id: c.id, categoryId: c.categoryId })) }
}

interface Props {
  categories: Category[]; channels: Channel[]; admin: boolean; current: string | undefined; callId: string | null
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
  onOpen: (c: Channel) => void; onChat: (c: Channel) => void; onEdit: (c: Channel) => void; onAdd: (categoryId: string | null) => void
  onEditCategory: (g: Category) => void; onLayout: (layout: Layout) => void
}

export function Sidebar({ categories, channels, admin, current, callId, unread, writing, silenced, onMute, inside, live, muted, deaf, cameras, topics, since, onTopic, onOpen, onChat, onEdit, onAdd, onEditCategory, onLayout }: Props) {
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
    const here = c.type === 'voice' ? inside(c.id) : []
    const quiet = silenced.includes(c.id)
    return (
      <li key={c.id} {...drag('channel', c.id)} {...drop((id) => { if (id && id !== c.id) onLayout(moveChannel(categories, channels, id, c.categoryId, c.id)) })}>
        <div className={'channel' + (current === c.id ? ' active' : '') + (quiet ? ' silenced' : '')}>
          <button onClick={() => onOpen(c)} aria-current={current === c.id ? 'page' : undefined}
            aria-keyshortcuts={admin ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
            onKeyDown={(e) => { // Reordering without a mouse.
              if (!admin || !e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
              e.preventDefault()
              const up = e.key === 'ArrowUp'
              if (up ? i === 0 : i === siblings.length - 1) return
              onLayout(moveChannel(categories, channels, c.id, c.categoryId, up ? siblings[i - 1]!.id : siblings[i + 2]?.id))
            }}>
            <Icon name={c.private ? 'lock' : c.type === 'text' ? 'hash' : 'voice'} size={18} />
            <span className="name">{c.name}{!!c.private && <span className="sr"> (privado)</span>}</span>
            <TypingDots who={writing[c.id]} />
            {!!unread[c.id]?.count && <b className={'badge' + (unread[c.id]!.mentions ? '' : ' quiet')}>{!!unread[c.id]!.mentions && '@ '}{unread[c.id]!.count}</b>}
          </button>
          <div className="channel-end">
            {c.type === 'voice' && since[c.id] !== undefined && <RoomClock since={since[c.id]!} />}
            <div className="channel-actions">
              <button className={'icon bell' + (quiet ? '' : ' remove')} aria-label={`Silenciar avisos de ${c.name}`} aria-pressed={quiet}
                title={quiet ? 'Silenciado: pulsa para volver a avisar' : 'Silenciar avisos'} onClick={() => onMute(c)}><Icon name={quiet ? 'bellOff' : 'bell'} size={16} /></button>
              {c.type === 'voice' && <button className="icon remove peek" aria-label={`Abrir chat de ${c.name}`} title="Abrir chat" onClick={() => onChat(c)}><Icon name="chat" size={16} /></button>}
              {(admin || c.manage) && <button className="icon remove" aria-label={`Editar ${c.name}`} onClick={() => onEdit(c)}><Icon name="edit" size={16} /></button>}
            </div>
          </div>
        </div>
        {c.type === 'voice' && (callId === c.id
          ? <button className="topic" aria-label={topics[c.id] ? `Cambiar estado: ${topics[c.id]}` : undefined} onClick={() => onTopic(c)}>{topics[c.id] ?? 'Poner estado'}</button>
          : topics[c.id] && <p className="topic">{topics[c.id]}</p>)}
        {!!here.length && <ul className="inside" aria-label={`En ${c.name}`}>{here.map((m) => {
          const now = callId === c.id ? live[m.id] : undefined
          return (
            <li key={m.id} className={now?.speaking ? 'speaking' : ''}>
              <button type="button" className="who" aria-label={`Ver perfil de ${m.name}`} onClick={() => show(m.id)}>
                <Avatar id={m.id} name={m.name} /><span className="name">{m.name}</span>
              </button>
              {now?.sharing && <b className="on-air">En vivo</b>}
              {(now ? now.camera : cameras.includes(m.id)) && <span role="img" aria-label="Cámara encendida" title="Cámara encendida"><Icon name="cam" size={16} /></span>}
              {(now ? now.muted : muted.includes(m.id)) && <span role="img" aria-label="Sin micro" title="Sin micro"><Icon name="micOff" size={16} /></span>}
              {deaf.includes(m.id) && <span role="img" aria-label="Ensordecido" title="Ensordecido"><Icon name="deaf" size={16} /></span>}
            </li>
          )
        })}</ul>}
      </li>
    )
  }

  const loose = channels.filter((c) => !categories.some((g) => g.id === c.categoryId))
  return (
    <>
      {!!(loose.length || admin) && <section {...drop((id) => { if (id) onLayout(moveChannel(categories, channels, id, null)) })}>
        {admin && <header><h2>Sin categoría</h2>
          <button className="icon" aria-label="Crear canal sin categoría" onClick={() => onAdd(null)}><Icon name="plus" size={18} /></button></header>}
        <ul>{loose.map((c, i) => row(c, loose, i))}</ul>
      </section>}
      {categories.map((g) => {
        const all = channels.filter((c) => c.categoryId === g.id)
        const open = !closed.includes(g.id)
        // Collapsed still shows where you are, what is unread and who is talking.
        const shown = open ? all : all.filter((c) => c.id === current || c.id === callId || unread[c.id]?.count || inside(c.id).length)
        return (
          <section key={g.id} aria-label={g.name} {...drop((id, category) => {
            if (id) onLayout(moveChannel(categories, channels, id, g.id))
            else if (category && category !== g.id) onLayout(moveCategory(categories, channels, category, g.id))
          })}>
            <header {...drag('category', g.id)}>
              <h2><button className="fold" aria-expanded={open} onClick={() => toggle(g.id)}><Icon name="down" size={14} />{g.name}</button></h2>
              {admin && <span>
                <button className="icon" aria-label={`Editar categoría ${g.name}`} onClick={() => onEditCategory(g)}><Icon name="edit" size={16} /></button>
                <button className="icon" aria-label={`Crear canal en ${g.name}`} onClick={() => onAdd(g.id)}><Icon name="plus" size={18} /></button>
              </span>}
            </header>
            <ul>{shown.map((c, i) => row(c, shown, i))}</ul>
          </section>
        )
      })}
    </>
  )
}
