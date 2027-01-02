import { useState } from 'react'
import { REQUEST_KINDS, type HelpRequest, type Member, type RequestKind } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { box, Field, Fieldset, Select } from '../../ui/Field.tsx'
import { Icon, type IconName } from '../../ui/Icon.tsx'
import { Option } from '../../ui/Option.tsx'
import { Hint } from '../../ui/Text.tsx'

export const KIND_ICONS: Record<RequestKind, IconName> = { review: 'code', question: 'question', blocker: 'blocked' }
const ABOUT = { review: '¿Qué hay que revisar?', question: '¿Cuál es tu duda?', blocker: '¿Qué te tiene bloqueado?' }

/** Asking someone for a review, an answer or help to go on. */
export function AskDialog({ people, to, onSent, onClose }: { people: Member[]; to?: string | undefined; onSent: (r: HelpRequest) => void; onClose: () => void }) {
  const [kind, setKind] = useState<RequestKind>('question')
  if (!people.length) return <Dialog title="Pedir ayuda" onClose={onClose}><Hint>Aún no hay nadie más en el equipo. Invita a alguien desde Miembros.</Hint></Dialog>
  return (
    <Dialog title="Pedir ayuda" saveLabel="Enviar" onClose={onClose} onSave={async (data) =>
      onSent(await api<HelpRequest>('/requests', { method: 'POST', body: { kind, to: data.get('to'), text: data.get('text'), link: String(data.get('link') ?? '').trim() || null } }))}>
      <Fieldset legend="¿Qué necesitas?">
        <div className="grid grid-cols-3 gap-2">{(Object.keys(REQUEST_KINDS) as RequestKind[]).map((k) => (
          <Option key={k} aria-pressed={kind === k} onClick={() => setKind(k)} className="min-h-18 content-center"><Icon name={KIND_ICONS[k]} />{REQUEST_KINDS[k]}</Option>
        ))}</div>
      </Fieldset>
      <Select label="¿A quién?" name="to" defaultValue={to ?? ''} required>
        <option value="" disabled>Elige a alguien</option>
        {people.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </Select>
      <label className="grid gap-1.5 text-sm font-semibold text-ink">{ABOUT[kind]}
        <textarea data-slot="input" name="text" required maxLength={1000} rows={3} autoFocus className={box + ' h-auto resize-y py-2.5'} /></label>
      <Field label="Enlace (opcional)" name="link" type="url" inputMode="url" maxLength={500} placeholder={kind === 'review' ? 'https://github.com/…/pull/12' : 'https://…'} />
      <Hint>{kind === 'blocker' ? 'Un bloqueo es lo que no te deja seguir trabajando.' : 'Le llega un aviso y queda en su Mi día hasta que lo atienda.'}</Hint>
    </Dialog>
  )
}
