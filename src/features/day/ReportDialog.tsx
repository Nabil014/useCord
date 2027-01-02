import type { Report } from '../../../shared/schema.ts'
import { api } from '../../lib/api.ts'
import { dayOf } from '../../lib/dates.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { box } from '../../ui/Field.tsx'
import { Hint } from '../../ui/Text.tsx'

const Long = ({ label, name, value, rows }: { label: string; name: string; value: string; rows: number }) => (
  <label className="grid gap-1.5 text-sm font-semibold text-ink">{label}
    <textarea data-slot="input" name={name} defaultValue={value} rows={rows} className={box + ' h-auto resize-y py-2.5'} /></label>
)

/** `did` is what the app knows you did today; a report already sent comes back as you left it. */
export function ReportDialog({ report, did, onSent, onClose }: { report?: Report | undefined; did: string[]; onSent?: () => void; onClose: () => void }) {
  return (
    <Dialog title={report ? 'Corregir mi reporte' : 'Reporte del día'} saveLabel={report ? 'Guardar' : 'Enviar'} size="lg" onClose={onClose} onSave={async (data) => {
      const lines = String(data.get('did')).split('\n').map((l) => l.trim()).filter(Boolean)
      await api('/reports/' + (report?.day ?? dayOf(Date.now())), { method: 'PUT', body: { did: lines, next: data.get('next'), blocked: data.get('blocked') } })
      onSent?.()
    }}>
      <Hint>{report || !did.length ? 'Lo ve todo el equipo.' : 'Ya está armado con lo que hiciste hoy. Quita lo que sobre. Lo ve todo el equipo.'}</Hint>
      <Long label="Qué hiciste (una cosa por línea)" name="did" rows={5} value={(report?.did ?? did).join('\n')} />
      <Long label="Qué sigue" name="next" rows={2} value={report?.next ?? ''} />
      <Long label="Qué te bloquea" name="blocked" rows={2} value={report?.blocked ?? ''} />
    </Dialog>
  )
}
