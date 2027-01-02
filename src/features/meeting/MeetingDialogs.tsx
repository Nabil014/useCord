import { TEMPLATES, TIMERS, type TemplateId } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import { Button } from '../../ui/Button.tsx'
import { Dialog } from '../../ui/Dialog.tsx'
import { Field } from '../../ui/Field.tsx'
import { Modal } from '../../ui/Modal.tsx'
import { Hint } from '../../ui/Text.tsx'

export function TemplateDialog({ onPick, onClose }: { onPick: (id: TemplateId) => void; onClose: () => void }) {
  return (
    <Modal title="Empezar con una plantilla" onClose={onClose}>
      <ul className="-mx-2 grid min-h-0 overflow-y-auto">{(Object.entries(TEMPLATES) as [TemplateId, typeof TEMPLATES[TemplateId]][]).map(([id, t]) => (
        <li key={id} className="border-b border-line last:border-0"><button data-slot="button" type="button" className="grid w-full gap-0.5 rounded-lg px-2 py-3 text-left hover:bg-raised" onClick={() => { onClose(); onPick(id) }}>
          <span className="flex items-baseline justify-between gap-3 font-semibold">{t.name}<span className="shrink-0 text-sm font-medium text-dim">{t.minutes} min</span></span>
          <span className="text-sm text-dim">{t.topics.join(' · ')}</span>
        </button></li>
      ))}</ul>
      <Hint>Se transcribe si el servidor lo permite. Cada persona decide si se anota lo que dice.</Hint>
    </Modal>
  )
}

export function TimerDialog({ onPick, onClose }: { onPick: (minutes: number) => void; onClose: () => void }) {
  return (
    <Modal title="Temporizador" onClose={onClose}>
      <p className="text-dim">Lo ve toda la sala, y suena al terminar.</p>
      <div className="grid grid-cols-3 gap-2">{TIMERS.map((n) => <Button key={n} className="px-2" onClick={() => { onClose(); onPick(n) }}>{n} min</Button>)}</div>
    </Modal>
  )
}

/** `path` is where it is saved: the room's meeting, or one that ended. */
export function DecisionDialog({ path, onClose }: { path: string; onClose: () => void }) {
  return (
    <Dialog title="Anotar decisión" saveLabel="Anotar" onClose={onClose} onSave={(data) => api(path, { method: 'POST', body: { text: data.get('text'), why: data.get('why'), discarded: data.get('discarded') } })}>
      <Field label="¿Qué se decidió?" name="text" required maxLength={500} autoFocus />
      <Field label="¿Por qué? (opcional)" name="why" maxLength={500} />
      <Field label="¿Qué se descartó? (opcional)" name="discarded" maxLength={500} />
    </Dialog>
  )
}
