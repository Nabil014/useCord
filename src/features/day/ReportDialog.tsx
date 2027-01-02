import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import type { Report, TeamDay } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { dayOf } from '../../lib/dates.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { box } from '../../ui/Field.tsx'
import { ErrorText, Hint } from '../../ui/Text.tsx'
import { Tabs } from './Tabs.tsx'

type Words = Record<'did' | 'next' | 'blocked', string>
/** What was being written, while you ask for help. */
let kept: Words | null = null

const Long = ({ label, name, value, rows }: { label: string; name: keyof Words; value: string; rows: number }) => (
  <label className="grid gap-1.5 text-sm font-semibold text-ink">{label}
    <textarea data-slot="input" name={name} defaultValue={value} rows={rows} className={box + ' h-auto resize-y py-2.5'} /></label>
)

/** Today's: `did` is what the app knows you did; one already sent comes back as you left it. */
export function ReportDialog({ me, did, onClose }: { me: string; did: string[]; onClose: () => void }) {
  const [day] = useState(() => dayOf(Date.now()))
  const [found, setFound] = useState<{ report: Report | undefined } | null>(null), [error, setError] = useState('')
  useEffect(() => {
    let gone = false
    api<TeamDay>('/team/' + day).then(({ reports }) => { if (!gone) setFound({ report: reports.find((r) => r.userId === me) }) }, (e) => { if (!gone) setError(messageOf(e)) })
    return () => { gone = true }
  }, [day, me])
  const close = () => { kept = null; onClose() }
  const report = found?.report
  const words: Words = kept ?? { did: (report?.did ?? did).join('\n'), next: report?.next ?? '', blocked: report?.blocked ?? '' }
  return (
    <Dialog title={report ? 'Corregir mi reporte' : 'Reporte del día'} saveLabel={report ? 'Guardar' : 'Enviar'} size="lg" onClose={close} onSave={found ? async (data) => {
      const lines = String(data.get('did')).split('\n').map((l) => l.trim()).filter(Boolean)
      await api('/reports/' + day, { method: 'PUT', body: { did: lines, next: data.get('next'), blocked: data.get('blocked') } })
      toast(report ? 'Reporte corregido' : 'Reporte enviado', { description: 'Lo ve todo el equipo en Mi equipo.' })
    } : undefined}>
      <Tabs now="report" />
      <ErrorText>{error}</ErrorText>
      {found ? <div className="grid gap-4" onChange={(e) => { const { name, value } = e.target as unknown as HTMLTextAreaElement; kept = { ...(kept ?? words), [name]: value } }}>
        <Hint>{report || !did.length ? 'Lo ve todo el equipo.' : 'Ya está armado con lo que hiciste hoy. Quita lo que sobre. Lo ve todo el equipo.'}</Hint>
        <Long label="Qué hiciste (una cosa por línea)" name="did" rows={5} value={words.did} />
        <Long label="Qué sigue" name="next" rows={2} value={words.next} />
        <Long label="Qué te bloquea" name="blocked" rows={2} value={words.blocked} />
      </div> : !error && <Hint role="status" className="min-h-80">Preparando tu reporte…</Hint>}
    </Dialog>
  )
}
