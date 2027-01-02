import { personStyle, photos, states } from '../lib/people.ts'
import { cn } from './cn.ts'
import { Moving } from './Moving.tsx'

const initial = (name: string) => (name[0] ?? '?').toUpperCase()

export function Avatar({ id, name, online, className }: { id: string; name: string; online?: boolean; className?: string }) {
  return <span className={cn('avatar', online && 'online ' + (states.get(id) ?? ''), className)} style={personStyle(id)} aria-hidden="true">
    {photos.get(id) ? <Moving src={`/api/avatars/${id}?v=${photos.get(id)}`} avatar /> : initial(name)}
  </span>
}
