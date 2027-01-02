// The first steps of who opens the office: its name, its teams, and the link for the others.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { api, messageOf } from '../../lib/api.ts'
import { Button, IconButton } from '../../ui/Button.tsx'
import { box, Field } from '../../ui/Field.tsx'
import { Icon } from '../../ui/Icon.tsx'
import { cn } from '../../ui/cn.ts'
import { ErrorText } from '../../ui/Text.tsx'
import { AuthPage } from '../auth/index.ts'

const USUAL = ['Diseño', 'Desarrollo', 'Ventas', 'Soporte', 'Marketing', 'Administración']
const same = (a: string, b: string) => a.toLocaleLowerCase('es') === b.toLocaleLowerCase('es')

/** The menu as the others will find it. */
function Preview({ name, teams }: { name: string; teams: string[] }) {
  const row = 'flex min-h-9 items-center gap-3 font-medium', title = 'mt-5 mb-1 text-sm font-semibold text-dim'
  return (
    <div className="mx-auto w-full max-w-80 rounded-2xl border border-line bg-side p-5 text-ink">
      <p className="flex items-center gap-3 text-lg font-bold"><span className="grid size-9 shrink-0 place-items-center rounded-md bg-accent text-on-accent">{(name.trim()[0] ?? 'O').toUpperCase()}</span><span className="min-w-0 truncate">{name.trim() || 'Tu oficina'}</span></p>
      <p className={title}>Canales</p><p className={row}><Icon name="news" size={18} />Anuncios</p><p className={row}><Icon name="hash" size={18} />general</p>
      <p className={title}>Salas</p>{['Sala principal', ...teams].slice(0, 9).map((t) => <p key={t} className={row}><span className="ml-1 mr-1 size-2 shrink-0 rounded-full border-2 border-dim" /><span className="min-w-0 truncate">{t}</span></p>)}
      {teams.length > 8 && <p className="text-sm text-dim">y {teams.length - 8} más</p>}
    </div>
  )
}

export function Start({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(1)
  const [name, setName] = useState('')
  const [teams, setTeams] = useState<string[]>([])
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (step > 1) heading.current?.focus() }, [step])

  const toggle = (team: string) => setTeams((now) => (now.some((t) => same(t, team)) ? now.filter((t) => !same(t, team)) : [...now, team]))
  const add = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget, team = String(new FormData(form).get('team')).trim()
    if (team && !teams.some((t) => same(t, team))) setTeams([...teams, team])
    form.reset()
  }
  async function open() {
    setBusy(true); setError('')
    try {
      await api('/office', { method: 'POST', body: { name, teams } })
      const { code } = await api<{ code: string }>('/invites', { method: 'POST', body: { uses: 25 } })
      setLink(`${location.origin}/#invite=${code}`); setStep(3)
    } catch (e) { setError(messageOf(e)) }
    setBusy(false)
  }

  const Top = ({ title, children }: { title: string; children: ReactNode }) => <div className="grid gap-2"><p className="text-sm font-semibold text-dim">Paso {step} de 3</p><h1 ref={heading} tabIndex={-1} className="text-2xl font-bold tracking-tight outline-0">{title}</h1><p className="text-dim">{children}</p></div>
  const later = <Button look="ghost" onClick={onDone}>Ahora no</Button>
  return (
    <AuthPage aside={<Preview name={name} teams={teams} />}>
      {step === 1 && <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); setStep(2) }}>
        {Top({ title: 'Ponle nombre a tu oficina', children: 'El de tu empresa o tu equipo. Lo verán todos al entrar.' })}
        <Field label="Nombre" name="office" value={name} onChange={(e) => setName(e.target.value)} required maxLength={48} autoFocus autoComplete="organization" />
        <div className="flex items-center justify-between gap-2">{later}<Button type="submit" look="primary" disabled={!name.trim()}>Seguir</Button></div>
      </form>}
      {step === 2 && <div className="grid gap-5">
        {Top({ title: '¿Qué equipos tienen?', children: 'Cada uno recibe una sala para hablar. Puedes cambiarlos cuando quieras.' })}
        <div className="flex flex-wrap gap-2" role="group" aria-label="Equipos">
          {USUAL.map((t) => { const on = teams.some((x) => same(x, t)); return <Button key={t} size="sm" aria-pressed={on} className="aria-pressed:bg-accent aria-pressed:text-on-accent" onClick={() => toggle(t)}>{on && <Icon name="check" size={16} />}{t}</Button> })}
          {teams.filter((t) => !USUAL.some((u) => same(u, t))).map((t) => <span key={t} className="inline-flex min-h-9 min-w-0 items-center gap-0.5 rounded-md bg-accent pl-3.5 text-sm font-semibold text-on-accent"><span className="min-w-0 truncate">{t}</span><IconButton icon="close" size={16} label={`Quitar ${t}`} className="text-on-accent hover:bg-transparent hover:text-on-accent" onClick={() => toggle(t)} /></span>)}
        </div>
        <form className="flex gap-2" onSubmit={add}><input data-slot="input" name="team" aria-label="Otro equipo" placeholder="Otro equipo" maxLength={48} autoComplete="off" className={cn(box, 'min-w-0 flex-1')} /><Button type="submit">Añadir</Button></form>
        <ErrorText>{error}</ErrorText>
        <div className="flex items-center justify-between gap-2"><Button look="ghost" onClick={() => setStep(1)}>Atrás</Button><Button look="primary" disabled={busy} onClick={open}>{teams.length ? 'Abrir la oficina' : 'Seguir sin equipos'}</Button></div>
      </div>}
      {step === 3 && <div className="grid gap-5">
        {Top({ title: `${name.trim()} ya está abierta`, children: 'Envía este enlace a tu equipo. Sirve para 25 personas durante 7 días.' })}
        <Field label="Enlace de invitación" value={link} readOnly onFocus={(e) => e.target.select()} />
        <div className="flex flex-wrap items-center justify-between gap-2"><Button onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true), () => setError('Copia el enlace a mano.'))}>{copied ? <><Icon name="check" size={18} />Copiado</> : 'Copiar enlace'}</Button><Button look="primary" onClick={onDone}>Entrar a la oficina</Button></div>
        <ErrorText>{error}</ErrorText>
      </div>}
    </AuthPage>
  )
}
