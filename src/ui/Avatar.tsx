import { personStyle, photos, states } from '../lib/people.ts'
import { lookOf } from '../lib/faces.ts'
import { cn } from './cn.ts'
import { Face } from './Face.tsx'
import { Moving } from './Moving.tsx'

/** Someone's photo or, without one, a face drawn for them over their color. */
export function Avatar({ id, online, className }: { id: string; name: string; online?: boolean; className?: string }) {
  return <span className={cn('avatar', online && 'online ' + (states.get(id) ?? ''), className)} style={personStyle(id)} aria-hidden="true">
    {photos.get(id) ? <Moving src={`/api/avatars/${id}?v=${photos.get(id)}`} avatar /> : <Face look={lookOf(id)} className="size-full rounded-full" />}
  </span>
}
