// The profile cards: yours, to change what you change often, and everyone else's, to read.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { AVAILABILITY, type Availability, type Member } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { stateText } from '../../lib/people.ts'
import { Icon } from '../../ui/Icon.tsx'
import { Button, IconButton } from '../../ui/Button.tsx'
import { cn } from '../../ui/cn.ts'
import { ErrorText, Hint } from '../../ui/Text.tsx'
import { RoomClock } from '../../ui/RoomClock.tsx'
import { Banner, Framed, Identity, Lettered, themeOf } from './Identity.tsx'
import { usePhoto } from './usePhoto.tsx'

const tag = 'rounded-sm bg-raised px-2 py-0.5 text-xs font-semibold'
const shutLook = 'absolute top-3 right-3 z-2 size-11 rounded-full bg-[#0c0818d1] text-white hover:bg-[#0c0818] hover:text-white'
const exit = 'flex min-h-11 items-center gap-3 rounded-md px-2.5 text-left font-semibold transition-colors hover:bg-raised'

function Card({ className, style, label, onClose, children }: { className: string; style: CSSProperties; label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current!.showModal() }, [])
  return (
    <dialog ref={ref} data-slot="modal" className={cn('m-auto max-h-[calc(100dvh-32px)] w-[min(340px,calc(100vw-32px))] overflow-x-hidden overflow-y-auto rounded-2xl p-0 text-ink shadow-pop backdrop:bg-black/40 open:grid', className)} style={style} onClose={onClose} aria-label={label} onClick={(e) => {
      const box = ref.current!.getBoundingClientRect() // A click on the backdrop closes it.
      if (e.target === ref.current && (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)) onClose()
    }}>{children}</dialog>
  )
}

/** What each person says, and the teams they are in with the role they have there. */
export function About({ member: m, teams }: { member: Member; teams: string[] }) {
  return (
    <div className="about grid gap-3 empty:hidden">
      {m.status && <p className="says">{m.status}</p>}
      {(!!m.admin || !!teams.length) && <ul className="flex flex-wrap gap-1.5" aria-label="Equipos">
        {!!m.admin && <li className={tag}>Admin</li>}
        {teams.map((t) => <li key={t} className={tag}>{t}</li>)}
      </ul>}
    </div>
  )
}

/** Yours, for what changes during the day: each thing is one click away. The rest is in the editor and in the settings. */
export function ProfileDialog({ me, teams, onStyle, onSettings, onClose }: { me: Member; teams: string[]; onStyle: () => void; onSettings: () => void; onClose: () => void }) {
  const [text, setText] = useState(me.status)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const { parts, reading, pick, pickFace } = usePhoto(me)
  const theme = themeOf(me)
  const save = async (body: Partial<Pick<Member, 'status' | 'availability'>>) => {
    setError('')
    try { await api('/me', { method: 'PATCH', body: { name: me.name, status: me.status, ...body } }); return true } catch (e) { setError(messageOf(e)); return false }
  }
  return (
    <Card className={'gap-4 pb-2 md:mt-auto md:mr-auto md:mb-17 md:ml-20 max-md:mb-[max(16px,env(safe-area-inset-bottom))]' + theme.className} style={theme.style} label="Mi perfil" onClose={onClose}>
      <IconButton icon="close" label="Cerrar" className={shutLook} onClick={onClose} />
      <Banner member={me} />
      <div className="identity">
        <button data-slot="button" type="button" className="relative z-1 -mt-17.5 -ml-1.5 self-start rounded-full [grid-area:photo] [&>.framed]:m-0 [&>.framed]:block" aria-label="Cambiar foto" title="Cambiar foto" disabled={reading} onClick={pick}>
          {/* The whole photo is the button; the pencil says so without having to try. */}
          <Framed member={me} online /><span className="absolute right-0.5 bottom-1.5 z-2 grid size-8 place-items-center rounded-full border-3 border-(--shade) bg-white text-[#17121f]"><Icon name="edit" size={16} /></span>
        </button>
        {/* What you say comes out of your photo. */}
        <form className="relative -mt-0.5 flex min-w-0 items-end self-start rounded-xl bg-[#0c0818] p-1 text-white [grid-area:note] before:absolute before:top-4 before:-left-1.25 before:size-3 before:rotate-45 before:rounded-[3px] before:bg-inherit has-[textarea:focus-visible]:ring-2 has-[textarea:focus-visible]:ring-white"
          onSubmit={async (e) => { e.preventDefault(); if (await save({ status: text.trim() })) setSaved(true) }}>
          <textarea data-slot="input" className="relative field-sizing-content max-h-45 min-h-10 min-w-0 flex-1 resize-none bg-[#0c0818] p-2.5 text-sm text-white outline-none placeholder:text-[#b9b4c8]" aria-label="Mensaje de estado" rows={1} maxLength={80} placeholder="¿En qué estás?" value={text}
            onChange={(e) => { setText(e.target.value.replace(/\n/g, ' ')); setSaved(false) }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form!.requestSubmit() } }} />
          {saved ? <span className="grid size-10 shrink-0 place-items-center text-[#b8f5d6]" role="status"><Icon name="check" size={18} /><span className="sr-only">Guardado</span></span>
            : text.trim() !== me.status && <IconButton type="submit" icon="check" size={18} label="Guardar" className="size-10 bg-accent text-on-accent hover:bg-accent/85 hover:text-on-accent" />}
        </form>
        <Lettered member={me} />
      </div>
      <About member={{ ...me, status: '' }} teams={teams} />
      {parts}
      <div className="mx-4.5 grid grid-cols-2 gap-2" role="group" aria-label="Estado">
        {(Object.keys(AVAILABILITY) as Availability[]).map((id) => (
          <button key={id} data-slot="button" type="button" className="flex min-h-11 items-center gap-2.5 rounded-lg bg-raised px-3 text-left text-sm font-semibold transition-colors hover:bg-high aria-pressed:inset-ring-2 aria-pressed:inset-ring-link"
            aria-pressed={me.availability === id} onClick={() => save({ availability: id })}>
            <svg className="shrink-0 rounded-full ring-3 ring-[#0c0818]" aria-hidden="true" width="12" height="12" viewBox="0 0 12 12"><circle className={'dot ' + id} cx="6" cy="6" r="6" /></svg>{AVAILABILITY[id]}
          </button>
        ))}
        {me.availability === 'dnd' && <Hint className="col-span-full">No suenan ni avisan las menciones, los mensajes privados ni las llamadas.</Hint>}
      </div>
      <ErrorText className="px-(--pad)">{error}</ErrorText>
      <div className="grid border-t border-line px-2 pt-2">
        <button data-slot="button" type="button" className={exit} onClick={pickFace}><Icon name="smile" size={18} />Elegir avatar<Icon name="right" size={16} className="ml-auto opacity-70" /></button>
        <button data-slot="button" type="button" className={exit} onClick={onStyle}><Icon name="edit" size={18} />Personalizar perfil<Icon name="right" size={16} className="ml-auto opacity-70" /></button>
        <button data-slot="button" type="button" className={exit} onClick={onSettings}><Icon name="settings" size={18} />Todos los ajustes<Icon name="right" size={16} className="ml-auto opacity-70" /></button>
      </div>
    </Card>
  )
}

/** Someone else's profile: a card, or all of it. `room` is where they are talking, if you can see it. */
export function MemberCard({ member: m, online, room, teams, onMessage, onCall, onClose }: {
  member: Member; online: boolean; teams: string[]
  /** Without `onJoin` you cannot enter: it is a private call, or you are already there. */
  room: { name: string; since: number | undefined; onJoin?: () => void } | undefined
  onMessage: () => void; onCall: () => void; onClose: () => void
}) {
  const [full, setFull] = useState(false)
  const shut = useRef<HTMLButtonElement>(null)
  const theme = themeOf(m)
  const note = online ? stateText(m) : 'Sin conexión'
  return (
    <Card className={(full ? 'full w-[min(960px,calc(100vw-32px))] gap-3.5 pb-9 max-md:h-dvh max-md:max-h-none max-md:w-screen max-md:max-w-none max-md:rounded-none max-md:pb-[max(24px,env(safe-area-inset-bottom))]' : 'gap-3.5 pb-4.5') + theme.className} style={theme.style} label={`Perfil de ${m.name}`} onClose={onClose}>
      <IconButton ref={shut} icon="close" label="Cerrar" className={shutLook} onClick={onClose} />
      <Identity member={m} online={online} note={note + (room && !full ? ` · ${room.name}` : '')} />
      <About member={m} teams={teams} />
      <div className="reach grid gap-3.5">
        {full && room && <section className="flex flex-wrap items-center gap-3.5 rounded-lg bg-raised p-3.5" aria-label="Llamada">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#5ee6a8] text-[#06291e]"><Icon name="voice" size={22} /></span>
          <p className="grid min-w-0 flex-[1_1_130px] text-sm"><strong className="text-base font-semibold">{room.name}</strong>{room.since !== undefined && <span>Con gente desde hace <RoomClock since={room.since} /></span>}</p>
          {room.onJoin && <Button onClick={room.onJoin}>Unirse</Button>}
        </section>}
        <div className="flex flex-wrap gap-2">
          <Button look="primary" className="flex-auto px-3.5" onClick={onMessage}>Enviar mensaje</Button>
          {full ? <Button className="flex-auto px-3.5" onClick={onCall}><Icon name="phone" size={18} />Hablar</Button>
            : <Button className="flex-auto px-3.5" onClick={() => { shut.current!.focus(); setFull(true) }}>Ver perfil completo</Button>}
        </div>
      </div>
    </Card>
  )
}
