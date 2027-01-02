// What is left of a meeting: its summary, what each one has to do, what was decided, the notes, the whiteboard and the transcript.
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { Meeting, Member } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { hour } from '../../lib/dates.ts'
import type { Subscribe } from '../../lib/events.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { Button, IconButton } from '../../ui/Button.tsx'
import { cn } from '../../ui/cn.ts'
import { box } from '../../ui/Field.tsx'
import { Icon } from '../../ui/Icon.tsx'
import { Modal } from '../../ui/Modal.tsx'
import { ErrorText, Hint } from '../../ui/Text.tsx'
import { BoardPicture } from '../board/index.tsx'
import { summarize, support, TranscriptText } from '../transcription/index.ts'
import { DecisionDialog } from './MeetingDialogs.tsx'
import { NotesText } from './NotesText.tsx'
import { lasted } from './words.ts'

const day = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' })

const Part = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => (
  <section aria-label={title} className="grid gap-2"><header className="flex min-h-9 items-center justify-between gap-2"><h3 className="text-base font-bold">{title}</h3>{action}</header>{children}</section>
)

/** Written by this browser, if it can. With several transcripts, one after the other. */
function useSummary(meeting: Meeting | null) {
  const [state, setState] = useState<'no' | 'can' | 'writing'>('no')
  const [error, setError] = useState('')
  const begun = useRef(false)
  const wanted = !!meeting && !meeting.summary && !!meeting.files.length
  const write = useCallback(async (files: string[]) => {
    setState('writing'); setError('')
    try { for (const file of files) await summarize(file) } catch (e) { setError(`No se pudo resumir: ${messageOf(e)}`) }
    setState('can')
  }, [])
  useEffect(() => {
    if (!wanted || begun.current) return
    begun.current = true
    support().then((s) => { if (s === 'ready') void write(meeting.files); else if (s === 'download') setState('can') })
  }, [wanted])
  return { state, error, write }
}

export function MeetingRecord({ id, me, members, manage, subscribe, onClose }: { id: string; me: string; members: Member[]; manage: (channelId: string | null) => boolean; subscribe: Subscribe; onClose: () => void }) {
  const [meeting, setMeeting] = useState<Meeting | null>(null)
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(false)
  const [reading, setReading] = useState(false)
  const load = useCallback(() => api<Meeting>('/meetings/' + id).then(setMeeting, (e) => setError(messageOf(e))), [id])
  useEffect(() => {
    void load()
    api(`/meetings/${id}/seen`, { method: 'PUT' }).catch(() => {})
    return subscribe((e) => { if ((e.t === 'meeting-saved' && e.id === id) || e.t === 'reconnected') void load() })
  }, [load])
  const summary = useSummary(meeting)
  const act = (work: Promise<unknown>) => work.then(() => { setError(''); return load() }, (e) => setError(messageOf(e)))
  const nameOf = (user: string) => members.find((m) => m.id === user)?.name ?? 'Alguien'
  const path = '/meetings/' + id
  if (!meeting) return <Modal title="Reunión" size="lg" onClose={onClose}>{error ? <ErrorText>{error}</ErrorText> : <Hint role="status">Cargando…</Hint>}</Modal>
  const { editable, tasks, decisions } = meeting
  const addTask = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget, data = new FormData(form)
    act(api(path + '/tasks', { method: 'POST', body: { text: data.get('text'), to: data.get('to') || null } }).then(() => form.reset()))
  }
  const people = <>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</>
  const quiet = 'hover:bg-raised'
  return (
    <Modal title={meeting.title} size="lg" onClose={onClose}>
      <div className="-mx-5 grid min-h-0 content-start gap-6 overflow-y-auto px-5 *:min-w-0">
        <div className="grid gap-2">
          <p className="text-sm text-dim first-letter:uppercase">{day.format(meeting.started)}, {hour.format(meeting.started)} · {lasted(meeting.ended - meeting.started)} · {meeting.place}</p>
          <ul aria-label="Quién estuvo" className="flex flex-wrap gap-x-4 gap-y-1.5">{meeting.people.map((p) => <li key={p} className="flex min-w-0 items-center gap-2 text-sm font-medium"><Avatar id={p} name={nameOf(p)} className="size-6 text-xs" /><span className="truncate">{nameOf(p)}</span></li>)}</ul>
        </div>
        <Part title="Resumen">
          {meeting.summary ? <><p className="whitespace-pre-line wrap-anywhere">{meeting.summary.resumen}</p><Hint>Lo escribió un programa: puede tener errores.</Hint></>
            : summary.state === 'writing' ? <Hint role="status">Escribiendo el resumen en este navegador…</Hint>
              : summary.state === 'can' ? <div><Button size="sm" onClick={() => summary.write(meeting.files)}>Crear resumen</Button></div>
                : <Hint>{meeting.files.length ? 'Este navegador no puede escribir el resumen. Se puede crear desde Chrome en un computador.' : 'No se transcribió esta reunión, así que no hay resumen automático.'}</Hint>}
          <ErrorText>{summary.error}</ErrorText>
        </Part>
        <Part title="Pendientes">
          {!!tasks.length && <ul>{tasks.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-1.5 last:border-0">
              <span className={cn('min-w-0 flex-[1_1_220px] wrap-anywhere', t.done && 'text-dim line-through')}>{t.text}{t.done && <span className="sr-only"> (hecho)</span>}</span>
              <span className="flex items-center gap-1 max-sm:w-full">
                {editable && !t.done ? <select data-slot="input" aria-label={`Para quién: ${t.text}`} value={t.userId ?? ''} onChange={(e) => act(api(`${path}/tasks/${t.id}`, { method: 'PUT', body: { to: e.target.value } }))} className="h-9 max-w-44 min-w-0 flex-1 rounded-md border border-line bg-rail px-2 text-sm font-medium pointer-coarse:h-11">
                  {!t.userId && <option value="" disabled>¿Para quién?</option>}{people}</select>
                  : t.userId && <span className="text-sm text-dim">{t.userId === me ? 'Te toca' : nameOf(t.userId)}</span>}
                {editable && <IconButton icon="close" size={16} label={`Quitar: ${t.text}`} title="Quitar" className={quiet} onClick={() => act(api(`${path}/tasks/${t.id}`, { method: 'DELETE' }))} />}
              </span>
            </li>
          ))}</ul>}
          {editable ? <form onSubmit={addTask} className="flex flex-wrap gap-2">
            <input data-slot="input" name="text" required maxLength={300} aria-label="Nuevo pendiente" placeholder="Nuevo pendiente" autoComplete="off" className={cn(box, 'h-11 min-w-0 flex-[1_1_200px]')} />
            <select data-slot="input" name="to" aria-label="Para quién" className={cn(box, 'h-11 w-auto min-w-0 flex-[1_1_120px] px-2.5')}><option value="">¿Para quién?</option>{people}</select>
            <Button type="submit" className="px-4">Añadir</Button>
          </form> : !tasks.length && <Hint>No quedó nada por hacer.</Hint>}
        </Part>
        <Part title="Decisiones" action={editable && <IconButton icon="plus" label="Anotar decisión" className={quiet} onClick={() => setAdding(true)} />}>
          {decisions.length ? <ul>{decisions.map((d) => <li key={d.id} className="flex items-start gap-2 border-b border-line py-2 last:border-0">
            <div className="min-w-0 flex-1 wrap-anywhere"><p className="font-medium">{d.text}</p>{d.why && <p className="text-sm text-dim">{d.why}</p>}{d.discarded && <p className="text-sm text-dim">Se descartó: {d.discarded}</p>}</div>
            {editable && <IconButton icon="close" size={16} label={`Quitar: ${d.text}`} title="Quitar" className={quiet} onClick={() => act(api(`${path}/decisions/${d.id}`, { method: 'DELETE' }))} />}
          </li>)}</ul> : <Hint>No se anotó ninguna decisión.</Hint>}
        </Part>
        {!!meeting.summary?.pendientes.length && <Part title="Quedó sin decidir"><ul className="grid list-disc gap-1 pl-5 wrap-anywhere">{meeting.summary.pendientes.map((p, i) => <li key={i}>{p}</li>)}</ul></Part>}
        {meeting.notes && <Part title="Notas"><NotesText text={meeting.notes} /></Part>}
        {meeting.board && meeting.channelId && <Part title="Pizarra"><BoardPicture channelId={meeting.channelId} elements={meeting.board} /></Part>}
        {!!meeting.files.length && <Part title="Transcripción" action={<Button size="sm" aria-expanded={reading} onClick={() => setReading(!reading)}>{reading ? 'Ocultar' : 'Ver'}</Button>}>
          {reading ? meeting.files.map((f) => <TranscriptText key={f} fileId={f} />) : <Hint>Todo lo que se dijo, también en el chat de la sala.</Hint>}
        </Part>}
      </div>
      <ErrorText>{error}</ErrorText>
      {(editable || manage(meeting.channelId)) && <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2">
        {manage(meeting.channelId) && <Button size="sm" className="mr-auto bg-red/12 text-bad hover:bg-red/20" onClick={() => { if (confirm('¿Borrar lo que quedó de esta reunión? Los pendientes de cada persona se mantienen.')) api(path, { method: 'DELETE' }).then(onClose, (e) => setError(messageOf(e))) }}>Borrar</Button>}
        {meeting.sent ? <p className="flex items-center gap-1.5 text-sm text-dim"><Icon name="check" size={16} />Enviado a quienes estuvieron</p>
          : editable && meeting.people.some((p) => p !== me) && <Button size="sm" look="primary" onClick={() => act(api(path + '/send', { method: 'POST' }))}>Enviar resumen</Button>}
      </footer>}
      {adding && <DecisionDialog path={path + '/decisions'} onClose={() => { setAdding(false); void load() }} />}
    </Modal>
  )
}
