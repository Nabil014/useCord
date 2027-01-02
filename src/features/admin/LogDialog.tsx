import { useEffect, useState } from 'react'
import type { LogEntry } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { time } from '../../lib/dates.ts'
import { Button } from '../../ui/Button.tsx'
import { Dialog } from '../../ui/Dialog.tsx'
import { ErrorText } from '../../ui/Text.tsx'

export function LogDialog({ onClose }: { onClose: () => void }) {
  const [entries, setEntries] = useState<LogEntry[]>([])
  const [more, setMore] = useState(false)
  const [error, setError] = useState('')
  const load = (before?: number) => api<LogEntry[]>('/audit' + (before ? `?before=${before}` : '')).then((list) => {
    setEntries((l) => (before ? [...l, ...list] : list))
    setMore(list.length === 100)
  }, (e) => setError(messageOf(e)))
  useEffect(() => { load() }, [])
  return (
    <Dialog title="Registro de administración" size="lg" onClose={onClose}>
      <ErrorText>{error}</ErrorText>
      <ul className="divide-y divide-line">{entries.map((e) => (
        <li key={e.id} className="grid py-2 wrap-anywhere"><span><strong>{e.actor}</strong> · {e.action}{e.target && `: ${e.target}`}</span><small>{time.format(e.created)}</small></li>
      ))}</ul>
      {more && <Button size="sm" className="justify-self-center" onClick={() => load(entries.at(-1)!.id)}>Ver anteriores</Button>}
    </Dialog>
  )
}
