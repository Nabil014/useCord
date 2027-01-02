// What someone who isn't in sees: what this is for. It only promises what the app already does.
import type { ReactNode } from 'react'
import { Link } from 'wouter'
import { DAY, ENTER, JOIN } from '../../lib/address.ts'
import { cn } from '../../ui/cn.ts'
import { Icon, Mark, type IconName } from '../../ui/Icon.tsx'
import { Face, PEOPLE, type Person } from './Face.tsx'

const TOPICS = [['salas', 'Salas'], ['resumen', 'Resumen'], ['dia', 'Tu día'], ['canales', 'Canales'], ['herramientas', 'Herramientas'], ['dudas', 'Dudas']] as const
const TOOLS: [IconName, string][] = [['template', 'Plantillas con temas y tiempos listos'], ['notes', 'Notas que escriben todos a la vez'], ['decided', 'Ficha con lo que se decidió y por qué'], ['draw', 'Pizarra para dibujar entre todos'],
  ['cards', 'Tablero con tarjetas en columnas'], ['poll', 'Votaciones para decidir rápido'], ['clock', 'Temporizador a la vista de todos'], ['smile', 'Reacciones y sonidos en la llamada']]
const QUESTIONS = [
  ['¿Hay que instalar algo?', 'No. Funciona en el navegador, también en el teléfono.'],
  ['¿Se graban las llamadas?', 'No se guarda su audio ni su video. La transcripción es opcional y de cada persona solo se anota si acepta.'],
  ['¿Quién ve una sala privada?', 'Su equipo y quienes administran la oficina. Para los demás, esa sala no aparece en la lista.'],
  ['¿Cómo entra mi equipo?', 'Con un enlace de invitación. Nadie entra sin uno.'],
] as const

const wide = 'mx-auto w-[min(1200px,100%-40px)]'
const two = 'grid items-center gap-x-16 gap-y-10 md:grid-cols-2'
const title = 'text-[clamp(30px,4vw,48px)] leading-[1.06] font-bold tracking-[-0.028em] text-balance'
const text = 'mt-4 max-w-[52ch] text-[17px] leading-relaxed'
const action = 'inline-flex min-h-12 items-center justify-center rounded-lg bg-accent px-6 text-[17px] font-semibold text-on-accent transition-colors hover:bg-accent/85'
const panel = 'rounded-2xl bg-white p-5 sm:p-6'
const small = 'text-sm text-dim'
const chip = 'inline-flex min-h-9 items-center rounded-md bg-raised px-3.5 text-sm font-semibold'

const Band = ({ id, color, children }: { id: string; color: string; children: ReactNode }) =>
  <section id={id} className={cn('scroll-mt-4 py-[clamp(56px,8vw,104px)]', color)}><div className={wide}>{children}</div></section>

const Ask = ({ who, kind, icon, text, since, first }: { who: Person; kind: string; icon: IconName; text: string; since: string; first: string }) => (
  <div className="flex gap-3.5 border-b border-line py-4 first:pt-0 last:border-0 last:pb-0">
    <Face who={who} className="size-10 shrink-0 rounded-full" />
    <div className="min-w-0"><p className="flex flex-wrap items-center gap-x-2 gap-y-1"><strong>{who}</strong><span className="inline-flex items-center gap-1.5 rounded-md bg-mention px-2 py-0.5 text-sm font-medium"><Icon name={icon} size={14} />{kind}</span><span className={small}>{since}</span></p>
      <p className="mt-1 mb-3">{text}</p>
      <p className="flex flex-wrap gap-2"><span className={cn(chip, 'bg-accent text-on-accent')}>{first}</span><span className={chip}>Hablar ahora</span><span className={chip}>En 15 min</span></p></div>
  </div>
)
const Task = ({ who, text, done }: { who: string; text: string; done?: boolean }) => (
  <div className="flex gap-3.5 border-b border-line py-4 first:pt-0 last:border-0 last:pb-0">
    <span className={cn('mt-0.5 grid size-5 shrink-0 place-items-center rounded-sm border-2 border-field', done && 'border-link bg-link text-white')}>{done && <Icon name="check" size={14} />}</span>
    <div><p className={cn('font-medium', done && 'text-dim line-through')}>{text}</p><p className={small}>{who}</p></div>
  </div>
)
const Column = ({ name, cards }: { name: string; cards: string[] }) => (
  <div className="grid min-w-0 content-start gap-2 rounded-lg bg-raised p-2.5"><p className="px-1 text-sm font-semibold text-dim">{name}</p>{cards.map((c) => <p key={c} className="rounded-md bg-white p-2.5 text-sm font-medium">{c}</p>)}</div>
)

/** `inside`: you are signed in, so it offers going to the app instead of signing in. */
export function Landing({ inside }: { inside: boolean }) {
  const join = <Link href={inside ? DAY : JOIN} className={action}>{inside ? 'Abrir useCord' : 'Tengo una invitación'}</Link>
  return (
    <div className="bg-surface text-ink">
      <header className="on-shell overflow-hidden bg-side">
        <div className={wide}>
          <div className="flex h-19 items-center gap-1">
            <Link href={DAY} onClick={() => scrollTo(0, 0)} className="mr-auto flex min-h-11 items-center gap-2.5 rounded-md text-lg font-bold"><span className="grid size-8 place-items-center rounded-md bg-accent text-on-accent"><Mark size={19} /></span>useCord</Link>
            <nav aria-label="En esta página" className="hidden wide:flex">{TOPICS.map(([id, name]) => <a key={id} href={'#' + id} className="flex min-h-11 items-center rounded-md px-3.5 font-medium text-dim transition-colors hover:text-ink">{name}</a>)}</nav>
            <Link href={inside ? DAY : ENTER} className="flex min-h-11 items-center rounded-md px-4 font-semibold transition-colors hover:bg-raised">{inside ? 'Abrir' : 'Entrar'}</Link>
          </div>
          <div className="grid items-end gap-x-16 gap-y-7 pt-[clamp(28px,5vw,64px)] pb-10 md:grid-cols-[1.25fr_1fr]">
            <h1 className="max-w-[12ch] text-[clamp(42px,6.2vw,76px)] leading-none font-bold tracking-[-0.035em]">La oficina de tu empresa en una pantalla</h1>
            <div><p className="mb-6 max-w-[44ch] text-[17px] leading-relaxed">Mira qué equipos están reunidos, entra a una sala con un clic y que quede escrito lo que se decidió.</p>
              {join}</div>
          </div>
          <picture>
            <source media="(max-width: 760px)" srcSet="/landing/telefono.webp" width={780} height={1100} />
            <img src="/landing/oficina.webp" width={2720} height={1500} fetchPriority="high" alt="Una sala de useCord: cuatro personas en la llamada, el tablero de la reunión a un lado y la lista de canales y salas a la izquierda." className="block h-auto w-full rounded-t-2xl border border-b-0 border-line" />
          </picture>
        </div>
      </header>
      <main>
        <Band id="salas" color="bg-[#bff3d9]"><div className={two}>
          <div><h2 className={title}>Asómate antes de entrar</h2><p className={text}>Cada equipo tiene sus salas. Ves quién está dentro, de qué hablan y cuánto llevan, sin que nadie te vea ni te oiga hasta que entres.</p></div>
          <div className="mx-auto grid max-w-110 grid-cols-3 gap-4 sm:gap-6" aria-hidden="true">{PEOPLE.slice(4).map((p) => <div key={p} className="grid justify-items-center gap-2 font-semibold"><Face who={p} className="w-full rounded-full" />{p}</div>)}</div>
        </div></Band>
        <Band id="resumen" color="bg-surface"><div className={two}>
          <div className={cn(panel, 'bg-hover max-md:order-1')} aria-hidden="true"><Task text="Publicar la beta el jueves" who="Ana · Revisión de interfaz" /><Task text="Poner Google como primera opción" who="Luis · Revisión de interfaz" done /><Task text="Enviar la propuesta a los tres clientes" who="Tomás · Llamada semanal" /></div>
          <div><h2 className={title}>Lo que se acuerda no se pierde</h2><p className={text}>Al terminar una reunión quedan sus notas, sus decisiones y lo que le toca a cada quien. Si activas la transcripción, Chrome puede escribir también el resumen. Quien no estuvo lo ve en «Mi día».</p></div>
        </div></Band>
        <Band id="dia" color="bg-[#cfe5f6]"><div className={two}>
          <div><h2 className={title}>Nadie se queda esperando una respuesta</h2><p className={text}>Pide una revisión, pregunta una duda o avisa de un bloqueo. La otra persona ve el motivo y decide: hablar ahora, en 15 minutos o responder por texto. Al terminar el día, tu reporte ya está casi escrito.</p></div>
          <div className={panel} aria-hidden="true"><Ask who="Luis" kind="Revisión" icon="eye" since="hace 2 h" text="Registro en un solo paso" first="Empezar a revisar" /><Ask who="Elena" kind="Duda" icon="question" since="hace 35 min" text="¿Guardamos el correo si la persona cancela el registro?" first="Responder" /></div>
        </div></Band>
        <Band id="canales" color="bg-surface"><div className={two}>
          <div className={cn(panel, 'bg-hover max-md:order-1')} aria-hidden="true"><p className="mb-4 flex items-center gap-2 text-lg font-bold"><Icon name="news" />Anuncios</p>
            <div className="flex gap-3.5"><Face who="Nico" className="size-10 shrink-0 rounded-full" /><div><p><strong>Nico</strong> <span className={small}>09:05</span></p><p><span className="rounded-sm bg-mention px-1 font-semibold">@todos</span> El jueves publicamos la beta. El miércoles es el último día para unir cambios.</p><p className={cn(small, 'mt-2 flex items-center gap-1.5')}><Icon name="check" size={16} />Enterado: 8 de 11</p></div></div></div>
          <div><h2 className={title}>Un aviso para todos, sin perseguir a nadie</h2><p className={text}>Crea canales, elige quién los ve y quién publica. En los comunicados sabes quién se dio por enterado. Y si es importante, llama a todos a la vez.</p></div>
        </div></Band>
        <Band id="herramientas" color="bg-[#dccbec]"><div className={two}>
          <div><h2 className={title}>Todo lo que pide una reunión, sin salir de ella</h2><ul className="mt-6 grid gap-3 text-[17px] font-medium">{TOOLS.map(([icon, name]) => <li key={name} className="flex items-center gap-3"><Icon name={icon} size={22} className="shrink-0" />{name}</li>)}</ul></div>
          <div className={cn(panel, 'grid grid-cols-3 gap-2.5 max-sm:grid-cols-1')} aria-hidden="true"><Column name="Por hacer" cards={['Textos del registro', 'Probar en el teléfono']} /><Column name="En curso" cards={['Botón de Google']} /><Column name="Hecho" cards={['Propuesta elegida', 'Nuevo logo']} /></div>
        </div></Band>
        <Band id="dudas" color="bg-surface"><h2 className={title}>Antes de empezar</h2>
          <dl className="mt-10 grid gap-x-16 gap-y-8 md:grid-cols-2">{QUESTIONS.map(([q, a]) => <div key={q}><dt className="text-lg font-bold">{q}</dt><dd className="mt-1.5 max-w-[52ch] text-[17px] leading-relaxed text-dim">{a}</dd></div>)}</dl></Band>
      </main>
      <footer className="on-shell bg-side">
        <div className={cn(wide, two, 'py-[clamp(56px,8vw,104px)]')}><div><h2 className={title}>Tu equipo ya puede estar dentro</h2><p className={text}>Abre el enlace que te enviaron, elige tu nombre y entra.</p></div>
          <p className="flex flex-wrap gap-3">{join}{!inside && <Link href={ENTER} className={cn(action, 'bg-raised text-ink hover:bg-high')}>Entrar</Link>}</p></div>
        <p className={cn(wide, 'border-t border-line py-6 text-sm text-dim')}>useCord · Las personas de esta página son inventadas.</p>
      </footer>
    </div>
  )
}
