import { useState } from 'react'
import { toast } from 'sonner'
import { REQUEST_KINDS, type Channel, type HelpRequest, type Member, type RequestKind } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import { addChannel, meet, open, putRequest, showDay } from '../../store/actions.ts'
import { channelOf, isDay } from '../../store/selectors.ts'
import { get, usePick } from '../../store/store.ts'
import { talkTo, whereOf } from '../../store/talk.ts'
import { Button } from '../../ui/Button.tsx'
import { cn } from '../../ui/cn.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { box, Check, Field, Fieldset } from '../../ui/Field.tsx'
import { Icon, type IconName } from '../../ui/Icon.tsx'
import { Option } from '../../ui/Option.tsx'
import { Hint } from '../../ui/Text.tsx'
import { Tabs } from './Tabs.tsx'
import { choice, radio, WhoPicker } from './WhoPicker.tsx'

export const KIND_ICONS: Record<RequestKind, IconName> = { review: 'code', question: 'question', blocker: 'blocked' }
type What = RequestKind | 'meeting' | 'news'
const ABOUT: Record<What, { name: string; icon: IconName; is: string; about: string; example: string; send: string; max: number }> = {
  question: { name: REQUEST_KINDS.question, icon: KIND_ICONS.question, is: 'Tengo una pregunta', about: '¿Cuál es tu duda?', example: '¿Qué versión subimos a pruebas?', send: 'Enviar', max: 1000 },
  blocker: { name: REQUEST_KINDS.blocker, icon: KIND_ICONS.blocker, is: 'No puedo seguir', about: '¿Qué te tiene bloqueado?', example: 'No puedo entrar al servidor de pruebas', send: 'Enviar', max: 1000 },
  review: { name: REQUEST_KINDS.review, icon: KIND_ICONS.review, is: 'Que alguien lo mire', about: '¿Qué hay que revisar?', example: 'El menú nuevo de la oficina', send: 'Enviar', max: 1000 },
  meeting: { name: 'Reunión ahora', icon: 'phone', is: 'Les suena a todos', about: '¿Para qué?', example: 'Contar las novedades de la semana', send: 'Llamar', max: 200 },
  news: { name: 'Comunicado', icon: 'news', is: 'Que todos lo lean', about: '¿Qué quieres contar?', example: 'El lunes no hay oficina', send: 'Publicar', max: 4000 },
}
const toOne = (what: What): what is RequestKind => what !== 'meeting' && what !== 'news'

const EMPTY = { what: 'question' as What, to: '', channel: '', text: '', link: '' }
/** What was being written, while you look at your report. */
let kept: typeof EMPTY | null = null

/** «Avisar»: a question, something that blocks you or a review, for one person; and, for who runs a channel, a meeting now or an announcement.
    From a private chat, that person is already chosen. */
export function AskDialog({ people, to, what: first, onClose }: { people: Member[]; to?: string | undefined; what?: What | undefined; onClose: () => void }) {
  const s = usePick('members', 'presence', 'callId', 'channels')
  const [ask, setAsk] = useState(() => kept ?? { ...EMPTY, what: first ?? EMPTY.what, to: to ?? channelOf(get())?.peer ?? '' })
  const [linking, setLinking] = useState(!!ask.link)
  const change = (next: Partial<typeof EMPTY>) => { kept = { ...ask, ...next }; setAsk(kept) }
  const close = () => { kept = null; onClose() }

  const mine = s.channels.filter((c) => c.manage && !c.direct && !c.temporary && !c.guest)
  const places: Record<'meeting' | 'news', Channel[]> = { meeting: mine.filter((c) => c.mode !== 'announce'), news: mine.filter((c) => c.type === 'text' && c.mode === 'announce') }
  const offered = (Object.keys(ABOUT) as What[]).filter((w) => toOne(w) || places[w].length)
  const { what, text, link } = ask, { about, example, send, max } = ABOUT[what]
  const list = toOne(what) ? [] : places[what], place = list.find((c) => c.id === ask.channel) ?? list.find((c) => c.id === channelOf(get())?.id) ?? list.find((c) => !c.private) ?? list[0]
  const chosen = people.find((m) => m.id === ask.to), where = chosen && whereOf(s, chosen.id)

  const save = async (data: FormData, also: boolean) => {
    if (what === 'meeting') {
      const { room } = await api<{ room: Channel }>(`/channels/${place!.id}/call`, { method: 'POST', body: { reason: text, urgent: data.get('urgent') === 'on' } })
      addChannel(room)
      return meet(room, null)
    }
    if (what === 'news') {
      await api(`/channels/${place!.id}/messages`, { method: 'POST', body: { text, fileIds: [] } })
      return void toast(`Publicado en ${place!.name}`, { description: 'Cada uno lo verá en su Mi día hasta pulsar «Enterado».', action: { label: 'Ver', onClick: () => open(place!) } })
    }
    const sent = await api<HelpRequest>('/requests', { method: 'POST', body: { kind: what, to: ask.to, text, link: (what === 'review' || linking) && link.trim() || null } })
    putRequest(sent)
    if (also) return talkTo(sent.to, sent)
    toast(`Enviado a ${sent.toName}`, { description: 'Te avisamos cuando responda.', ...(!isDay(get()) && { action: { label: 'Ver en Mi día', onClick: showDay } }) })
  }
  if (!people.length) return <Dialog title="Avisar" size="lg" onClose={close}><Tabs now="ask" /><Hint>Aún no hay nadie más en el equipo. Invita a alguien desde Miembros.</Hint></Dialog>
  return (
    <Dialog title="Avisar" size="lg" saveLabel={send} onClose={close} onSave={save} also={toOne(what) && (where === 'here' || (where === 'free' && !s.callId)) ? 'Enviar y hablar' : undefined}>
      <Tabs now="ask" />
      <Fieldset legend="¿Qué necesitas?">
        <div className={cn('grid gap-2', offered.length === 4 ? 'grid-cols-2' : 'grid-cols-3 max-sm:grid-cols-2')}>{offered.map((w) => (
          <Option key={w} aria-pressed={what === w} onClick={() => change({ what: w })} className="min-h-11 grid-cols-[auto_minmax(0,1fr)] content-center items-center justify-items-start gap-x-3 gap-y-0 px-3 py-2.5 text-left">
            <Icon name={ABOUT[w].icon} className={cn('max-[359px]:hidden sm:row-span-2', w === 'blocker' ? 'text-bad' : 'text-link')} />{ABOUT[w].name}<span className="font-normal text-dim max-sm:hidden">{ABOUT[w].is}</span>
          </Option>
        ))}</div>
      </Fieldset>
      {toOne(what) ? <WhoPicker people={people} value={ask.to} onChange={(id) => change({ to: id })} />
        : <Fieldset legend={what === 'meeting' ? '¿A quiénes?' : '¿Dónde?'}>
          <div className="grid max-h-50 grid-cols-2 gap-1 overflow-y-auto p-0.5 max-[419px]:grid-cols-1">{list.map((c) => (
            <label key={c.id} className={choice}>
              <input data-slot="input" type="radio" name="channel" value={c.id} checked={place?.id === c.id} onChange={() => change({ channel: c.id })} className={radio} />
              <Icon name={c.private ? 'lock' : what === 'news' ? 'news' : c.type === 'voice' ? 'voice' : 'hash'} className="shrink-0 text-dim" />
              <span className="min-w-0 leading-tight"><strong className="block truncate font-semibold">{c.name}</strong><span className="block truncate text-sm text-dim">{c.private ? 'Solo quienes ven el canal' : 'Todo el equipo'}</span></span>
            </label>
          ))}</div>
        </Fieldset>}
      <label className="grid gap-1.5 text-sm font-semibold text-ink">{about}
        <textarea key={String(toOne(what))} data-slot="input" name="text" required maxLength={max} rows={3} autoFocus={!!ask.to || !toOne(what)} placeholder={example} value={text} onChange={(e) => change({ text: e.target.value })} className={box + ' h-auto resize-y py-2.5'} /></label>
      {what === 'meeting' ? <>
        <Check name="urgent">Es urgente: suena también a quien está en concentración</Check>
        <Hint>Entras en la sala y les suena a quienes están disponibles. Quien está en otra llamada recibe un aviso, y «No molestar» no suena nunca.</Hint>
      </> : what === 'news' ? <Hint>Avisa a todos y muestra cuántos lo vieron.</Hint> : <>
        {what === 'review' || linking
          ? <Field label="Enlace (opcional)" name="link" type="url" inputMode="url" maxLength={500} placeholder={what === 'review' ? 'https://github.com/…/pull/12' : 'https://…'} value={link} onChange={(e) => change({ link: e.target.value })} />
          : <Button size="sm" look="ghost" className="-ml-2 justify-self-start px-2" onClick={() => setLinking(true)}><Icon name="plus" size={16} />Añadir un enlace</Button>}
        <Hint role="status">{!chosen ? 'Le llega un aviso y queda en su Mi día hasta que lo atienda.'
          : where === 'quiet' && what === 'blocker' && chosen.availability !== 'dnd' ? `${chosen.name} no quiere interrupciones, pero un bloqueo le avisa una vez.`
            : where === 'quiet' || where === 'away' ? `${chosen.name} no puede ahora: lo verá en su Mi día.` : `A ${chosen.name} le llega un aviso y queda en su Mi día.`}</Hint>
      </>}
    </Dialog>
  )
}
