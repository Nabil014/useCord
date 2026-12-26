import type { CSSProperties } from 'react'

const COLORS = ['#ff8a3d', '#6cc5ff', '#b7a2ff', '#5fdca0', '#ff9dc0', '#ffd34e', '#ff7364', '#7fd6d6', '#cbe45c', '#e79bff', '#8fb0ff', '#f0b98f']

function preferred(id: string) {
  let hash = 0
  for (const c of id) hash = (hash * 31 + c.charCodeAt(0)) >>> 0
  return hash % COLORS.length
}
let assigned = new Map<string, number>()
let photos = new Map<string, number>()

/** Gives everyone a color of their own while there are enough; sorted by id so all browsers agree. */
export function assignPeople(people: { id: string; avatar: number }[]) {
  photos = new Map(people.map((p) => [p.id, p.avatar]))
  const ids = people.map((p) => p.id)
  const next = new Map<string, number>()
  let free = new Set(COLORS.keys())
  for (const id of [...ids].sort()) {
    if (!free.size) free = new Set(COLORS.keys())
    let color = preferred(id)
    while (!free.has(color)) color = (color + 1) % COLORS.length
    free.delete(color)
    next.set(id, color)
  }
  assigned = next
}

/** The same color everywhere: chat, member list and calls. */
export const personStyle = (id: string) => ({ '--person': COLORS[assigned.get(id) ?? preferred(id)] }) as CSSProperties
const initial = (name: string) => (name[0] ?? '?').toUpperCase()

export function Avatar({ id, name, online }: { id: string; name: string; online?: boolean }) {
  return <span className={'avatar' + (online ? ' online' : '')} style={personStyle(id)} aria-hidden="true">
    {photos.get(id) ? <img src={`/api/avatars/${id}?v=${photos.get(id)}`} alt="" /> : initial(name)}
  </span>
}

/** Overlapping avatars of the people in a room. */
export function Stack({ people, max = 5 }: { people: { id: string; name: string }[]; max?: number }) {
  return <span className="stack">{people.slice(0, max).map((p) => <Avatar key={p.id} {...p} />)}</span>
}
