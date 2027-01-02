import { personStyle, photos, states } from '../lib/people.ts'
import { Moving } from './Moving.tsx'

const initial = (name: string) => (name[0] ?? '?').toUpperCase()

export function Avatar({ id, name, online }: { id: string; name: string; online?: boolean }) {
  return <span className={'avatar' + (online ? ' online ' + (states.get(id) ?? '') : '')} style={personStyle(id)} aria-hidden="true">
    {photos.get(id) ? <Moving src={`/api/avatars/${id}?v=${photos.get(id)}`} avatar /> : initial(name)}
  </span>
}
