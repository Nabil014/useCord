// The color, photo and availability of each person, and opening their profile from anywhere.
import { createContext, type CSSProperties } from 'react'
import { AVAILABILITY, type Member } from '../../shared/schema.ts'

/** Opens someone's profile, from wherever their name shows. */
export const ShowProfile = createContext<(userId: string) => void>(() => {})
const COLORS = ['#ff8a3d', '#6cc5ff', '#b7a2ff', '#5fdca0', '#ff9dc0', '#ffd34e', '#ff7364', '#7fd6d6', '#cbe45c', '#e79bff', '#8fb0ff', '#f0b98f']

function preferred(id: string) {
  let hash = 0
  for (const c of id) hash = (hash * 31 + c.charCodeAt(0)) >>> 0
  return hash % COLORS.length
}

let assigned = new Map<string, number>()
export let photos = new Map<string, number>()
export let states = new Map<string, string>()

/** What someone is up to, in words. */
export const stateText = (m: Pick<Member, 'availability' | 'focus'>) => m.focus ? 'En concentración' : AVAILABILITY[m.availability]

/** Gives everyone a color of their own while there are enough; sorted by id so all browsers agree. */
export function assignPeople(people: { id: string; avatar: number; availability: string; focus: number | null }[]) {
  states = new Map(people.map((p) => [p.id, p.focus ? 'busy' : p.availability]))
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
export const personColor = (id: string) => COLORS[assigned.get(id) ?? preferred(id)]!
export const personStyle = (id: string) => ({ '--person': personColor(id) }) as CSSProperties
