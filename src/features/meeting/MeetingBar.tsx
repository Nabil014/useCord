// Over the call: what is being talked about, the time left and the tools you have open.
import { useEffect, useRef, useState } from 'react'
import { TEMPLATES, TOOLS } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import { play } from '../../lib/sounds.ts'
import { Button, IconButton } from '../../ui/Button.tsx'
import { cn } from '../../ui/cn.ts'
import { Icon } from '../../ui/Icon.tsx'
import type { Going } from './useRoomWork.ts'
import type { PanelTool, Tools } from './useTools.ts'

const two = (n: number) => String(n).padStart(2, '0')

/** Counts down for everyone at once, and rings at the end. */
function Timer({ ends, onStop }: { ends: number; onStop: () => void }) {
  const [left, setLeft] = useState(() => ends - Date.now())
  const rung = useRef(false)
  useEffect(() => {
    rung.current = ends <= Date.now()
    const tick = () => {
      const now = ends - Date.now()
      setLeft(now)
      if (now <= 0 && !rung.current) { rung.current = true; play('timeUp') }
    }
    tick()
    const timer = setInterval(tick, 250)
    return () => clearInterval(timer)
  }, [ends])
  const s = Math.max(0, Math.ceil(left / 1000))
  return (
    <div className="flex items-center gap-1.5"><Icon name="clock" size={16} />
      <span role="timer" aria-label="Temporizador" className={cn('font-semibold tabular-nums', s <= 10 && 'text-bad')}>{s ? `${Math.floor(s / 60)}:${two(s % 60)}` : 'Se acabó el tiempo'}</span>
      <IconButton icon="close" size={16} label="Quitar temporizador" className="hover:bg-high" onClick={onStop} /></div>
  )
}

export function MeetingBar({ channelId, live, tools, drawing, onBoard, onError }: {
  channelId: string; live: Going | null; tools: Tools
  /** The template uses the whiteboard. */
  drawing: boolean; onBoard: () => void; onError: (work: Promise<unknown>) => void
}) {
  const [now, setNow] = useState(Date.now)
  const template = live?.template ? TEMPLATES[live.template] : null, timer = live?.timer
  /** It stays a moment after it ends, to be seen. */
  const [shown, setShown] = useState(timer)
  useEffect(() => { setShown((old) => timer ?? (old && old.ends <= Date.now() ? old : null)) }, [timer])
  useEffect(() => { if (!template) return; const t = setInterval(() => setNow(Date.now()), 5000); setNow(Date.now()); return () => clearInterval(t) }, [template, live?.since])
  if (!template && !shown && !tools.tabs.length) return null
  const left = template ? Math.ceil((live!.since + template.minutes * 60_000 - now) / 60_000) : 0
  const topic = (n: number) => onError(api(`/voice/${channelId}/meeting`, { method: 'PATCH', body: { topic: n } }))
  return (
    <section aria-label="Reunión" className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl bg-side py-1.5 pr-2 pl-3.5 text-sm">
      {template && <div className="flex min-w-0 flex-[1_1_300px] flex-wrap items-center gap-x-3 gap-y-1">
        <p className="min-w-0 wrap-anywhere" role="status"><strong className="text-base font-bold">{template.topics[live!.topic]}</strong> <span className="text-dim">{template.name}, tema {live!.topic + 1} de {template.topics.length}</span></p>
        <span className={cn('tabular-nums', left < 0 ? 'font-semibold text-bad' : 'text-dim')}>{left > 0 ? `Quedan ${left} min` : left === 0 ? 'Se acaba el tiempo' : `${-left} min de más`}</span>
        <span className="flex gap-1">
          {live!.topic > 0 && <IconButton icon="left" label="Tema anterior" className="hover:bg-high" onClick={() => topic(live!.topic - 1)} />}
          {live!.topic < template.topics.length - 1 && <Button size="sm" onClick={() => topic(live!.topic + 1)}>Siguiente tema</Button>}
        </span>
      </div>}
      {shown && <Timer ends={shown.ends} onStop={() => { setShown(null); if (timer && timer.ends > Date.now()) onError(api(`/voice/${channelId}/timer`, { method: 'DELETE' })) }} />}
      {(!!tools.tabs.length || drawing) && <div role="group" aria-label="Herramientas abiertas" className="flex flex-wrap gap-1.5">
        {tools.tabs.map((t: PanelTool) => <span key={t} className="flex rounded-md bg-raised">
          <button data-slot="button" type="button" aria-pressed={tools.tool === t} className="flex min-h-9 items-center gap-2 rounded-l-md pl-3 pr-1.5 font-semibold hover:bg-high aria-pressed:text-live pointer-coarse:min-h-11" onClick={() => tools.toggle(t)}><Icon name={t} size={16} />{TOOLS[t]}</button>
          <IconButton icon="close" size={14} label={`Cerrar ${TOOLS[t]}`} className="w-7 rounded-l-none hover:bg-high pointer-coarse:w-11" onClick={() => tools.close(t)} />
        </span>)}
        {drawing && <Button size="sm" className="px-3" onClick={onBoard}><Icon name="draw" size={16} />{TOOLS.board}</Button>}
      </div>}
    </section>
  )
}
