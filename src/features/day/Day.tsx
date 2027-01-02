// «Mi día»: who waits for you, what you asked for and what you have to do.
import { useEffect, useState } from 'react'
import { turnOf, type HelpRequest, type Task } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import { ago, dayOf, hour } from '../../lib/dates.ts'
import type { Subscribe } from '../../lib/events.ts'
import { attempt, edit, jumpTo, putTask, showDay, showTeam } from '../../store/actions.ts'
import { useSelf, waitingOf } from '../../store/selectors.ts'
import { set, useApp, usePick } from '../../store/store.ts'
import { talkTo } from '../../store/talk.ts'
import { Button, IconButton } from '../../ui/Button.tsx'
import { cn } from '../../ui/cn.ts'
import { Icon, type IconName } from '../../ui/Icon.tsx'
import { Hint } from '../../ui/Text.tsx'
import { MissedMeetings, missedOf, TodayMeetings, useMeetings } from '../meeting/index.ts'
import { Part } from './Part.tsx'
import { acknowledge } from '../chat/index.ts'
import { RequestCard } from './RequestCard.tsx'
import { Team } from './Team.tsx'
import { useTeamDay } from './useTeamDay.ts'
import { dueText } from './words.ts'

/** It is ticked at once, and goes back if the server doesn't take it. */
const tick = (task: Task, done: boolean) => {
  putTask({ ...task, done: done ? Date.now() : null })
  attempt(() => api('/tasks/' + task.id, { method: 'PATCH', body: { done } }).catch((e) => { putTask(task); throw e }))
}

function TaskRow({ task, now }: { task: Task; now: number }) {
  const due = task.due && !task.done ? dueText(task.due, now) : null
  return (
    <li className="flex items-start gap-1 border-b border-line py-1.5 last:border-0">
      <label className="grid size-9 shrink-0 cursor-pointer place-items-center pointer-coarse:size-11">
        <input data-slot="input" type="checkbox" checked={!!task.done} aria-label={`Hecho: ${task.text}`} className="size-4.5 accent-link"
          onChange={(e) => tick(task, e.target.checked)} />
      </label>
      <button data-slot="button" type="button" title="Editar" onClick={() => edit({ kind: 'task', task })} className="min-h-9 min-w-0 flex-1 rounded-md px-1.5 py-1.5 text-left hover:bg-hover pointer-coarse:min-h-11">
        <span className={cn('block wrap-anywhere', task.done && 'text-dim line-through')}>{task.text}</span>
        {(due || task.byName) && <span className={cn('block text-sm', due?.late ? 'font-semibold text-bad' : 'text-dim')}>{[due?.text, task.byName && `De ${task.byName}`].filter(Boolean).join(' · ')}</span>}
      </button>
    </li>
  )
}

/** What you can do from here, in big. */
const Action = ({ icon, title, text, main, pressed, onClick }: { icon: IconName; title: string; text: string; main?: boolean; pressed?: boolean; onClick: () => void }) => (
  <button data-slot="button" type="button" aria-pressed={pressed} onClick={onClick} className={cn('flex min-h-18 items-center gap-3.5 rounded-xl px-4 py-3 text-left transition-colors',
    main ? 'bg-accent text-on-accent hover:bg-accent/85' : 'bg-raised hover:bg-high aria-pressed:bg-mention')}>
    <Icon name={icon} size={24} className="shrink-0" />
    <span className="min-w-0 leading-snug"><strong className="block font-bold">{title}</strong><span className={cn('block text-sm', !main && 'text-dim')}>{text}</span></span>
  </button>
)

function Mine({ now, subscribe }: { now: number; subscribe: Subscribe }) {
  const { requests, tasks, members, announcements, channels } = usePick('requests', 'tasks', 'members', 'announcements', 'channels')
  const self = useSelf(), waiting = useApp(waitingOf)
  const meetings = useMeetings(subscribe), missed = missedOf(meetings)
  const report = useTeamDay(dayOf(now), subscribe).team?.reports.find((r) => r.userId === self.id)
  const open = requests.filter((r) => r.status !== 'done')
  const forMe = open.filter((r) => r.to === self.id && turnOf(r) === self.id)
  const mine = open.filter((r) => r.from === self.id).sort((a, b) => Number(turnOf(b) === self.id) - Number(turnOf(a) === self.id) || a.created - b.created)
  // What you finish stays until tomorrow, in case it was by mistake.
  const todo = tasks.filter((t) => !t.done || dayOf(t.done) === dayOf(now))
  const card = (r: HelpRequest) => {
    const other = r.from === self.id ? r.to : r.from
    return <RequestCard key={r.id} request={r} me={self.id} now={now} onTalk={members.some((m) => m.id === other) ? () => talkTo(other, r) : undefined} />
  }
  return <>
    <div className="grid justify-items-start gap-4">
      <p className="text-2xl font-bold text-balance">{waiting ? waiting === 1 ? 'Tienes una cosa por atender' : `Tienes ${waiting} cosas por atender` : 'Nadie te espera ahora'}</p>
      <div className="grid w-full gap-3 sm:grid-cols-3">
        <Action icon="news" main title="Avisar" text="Una duda, un bloqueo, una reunión…" onClick={() => edit({ kind: 'ask' })} />
        <Action icon="report" title={report ? 'Corregir mi reporte' : 'Reporte del día'} text={report ? `Enviado a las ${hour.format(report.updated)}` : 'Se arma solo con lo que hiciste'} onClick={() => edit({ kind: 'report' })} />
        <Action icon="bellOff" title={self.focus ? 'Terminar concentración' : 'Concentrarme 1 hora'} text={self.focus ? `Hasta las ${hour.format(self.focus)}` : 'Solo te avisa un bloqueo'} pressed={!!self.focus}
          onClick={() => attempt(() => api('/me/focus', { method: 'PUT', body: { on: !self.focus } }))} />
      </div>
      {self.focus && <Hint role="status">Nadie te interrumpe hasta las {hour.format(self.focus)}. Los avisos te esperan aquí; solo un bloqueo suena una vez.</Hint>}
    </div>
    <div className="grid items-start gap-8 wide:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] wide:gap-12">
      <div className="grid gap-8">
        {!!announcements.length && <Part title="Comunicados sin confirmar">{announcements.map((m) => { const channel = channels.find((c) => c.id === m.channelId); return (
          <article key={m.id} aria-label={`Comunicado de ${m.author}`} className="border-b border-line py-4 last:border-0">
            <p className="text-sm text-dim"><strong className="font-semibold text-ink">{m.author}</strong>{channel && ` en ${channel.name}`} · {ago(m.created, now)}</p>
            <p className="mt-1 line-clamp-4 whitespace-pre-wrap wrap-anywhere">{m.text || m.files[0]?.name}</p>
            <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" look="primary" onClick={() => acknowledge(m.id)}>Enterado</Button><Button size="sm" onClick={() => jumpTo(m.channelId, m.id)}>Ver en el canal</Button></div>
          </article>
        ) })}</Part>}
        <Part title="Te esperan">{forMe.map(card)}{!forMe.length && <Hint className="py-4">Aquí verás las dudas, los bloqueos y las revisiones que te pidan.</Hint>}</Part>
        <Part title="Lo que pediste">{mine.map(card)}{!mine.length && <Hint className="py-4">Cuando preguntes algo o pidas una revisión, verás aquí cómo va.</Hint>}</Part>
      </div>
      <div className="grid gap-8">
        <Part title="Tus pendientes" action={<IconButton icon="plus" label="Añadir pendiente" onClick={() => edit({ kind: 'task' })} />}>
          {todo.length ? <ul>{todo.map((t) => <TaskRow key={t.id} task={t} now={now} />)}</ul>
            : <div className="grid justify-items-start gap-3 py-4"><Hint>No tienes nada pendiente.</Hint><Button size="sm" onClick={() => edit({ kind: 'task' })}>Añadir pendiente</Button></div>}
        </Part>
        <Part title="Reuniones de hoy"><TodayMeetings meetings={meetings} now={now} /></Part>
        {!!missed.length && <Part title="Qué me perdí"><MissedMeetings meetings={missed} now={now} /></Part>}
      </div>
    </div>
  </>
}

const tab = 'min-h-9 rounded-md px-3 text-sm font-semibold text-dim hover:bg-hover hover:text-ink aria-[current=page]:bg-raised aria-[current=page]:text-ink pointer-coarse:min-h-11'

export function Day({ subscribe, onPerson }: { subscribe: Subscribe; onPerson: (userId: string) => void }) {
  const { connected, view } = usePick('connected', 'view')
  const [now, setNow] = useState(Date.now)
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(timer) }, [])
  const mine = view === 'day'
  return <>
    <header className="flex h-15 shrink-0 items-center gap-1.5 border-b border-line pr-3 pl-5 max-md:pl-2">
      <IconButton icon="menu" label="Canales" className="md:hidden" onClick={() => set({ menu: true })} />
      <h2 className="mr-3 truncate text-lg font-bold max-sm:mr-1">Mi día</h2>
      <nav aria-label="Vistas de Mi día" className="flex flex-1 gap-1">
        <button data-slot="button" type="button" className={tab} aria-current={mine ? 'page' : undefined} onClick={showDay}>Lo mío</button>
        <button data-slot="button" type="button" className={tab} aria-current={mine ? undefined : 'page'} onClick={showTeam}>Mi equipo</button>
      </nav>
      {!connected && <span className="text-sm font-semibold text-live" role="status">Reconectando…</span>}
      {!mine && <IconButton icon="news" label="Avisar" className="md:hidden" onClick={() => edit({ kind: 'ask' })} />}
    </header>
    <div key={view} className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto grid max-w-260 gap-8 px-5 py-7 max-md:px-4 max-md:py-5">
        {mine ? <Mine now={now} subscribe={subscribe} /> : <Team subscribe={subscribe} onPerson={onPerson} />}
      </div>
    </div>
  </>
}
