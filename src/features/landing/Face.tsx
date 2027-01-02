// The made-up people of the landing page.
import { Face as Drawn } from '../../ui/Face.tsx'

/** Skin, hair, clothes, background and haircut: 0 short, 1 long, 2 bun, 3 beard. */
const FACES = {
  Ana: ['#e9b592', '#3a2119', '#f27d5c', '#f6cdb8', 1], Luis: ['#c98f69', '#1c1614', '#3f7fbf', '#b9d6ee', 0], Marta: ['#f0c6a6', '#9a4a22', '#2f8f77', '#c3e6d8', 2],
  Diego: ['#a86f4b', '#171212', '#e4b23f', '#f4e2b3', 3], Nico: ['#eec3a2', '#6d4628', '#44607c', '#c8d6e2', 0], Elena: ['#e6b18d', '#c98b3c', '#c4475f', '#f3c6cf', 2],
  Rubén: ['#8f5c3e', '#120e0e', '#5b9e55', '#cfe6c8', 3], Sofía: ['#edbf9d', '#2a1a18', '#2e8c9a', '#bfe2e6', 2], Tomás: ['#d39a74', '#4a2d1c', '#d96a3b', '#f5d0bb', 0],
  Julia: ['#f1c9ab', '#d0a24e', '#5b6ec0', '#ccd3f0', 1],
} as const
export type Person = keyof typeof FACES
export const PEOPLE = Object.keys(FACES) as Person[]

export function Face({ who, className }: { who: Person; className?: string }) {
  const [skin, hair, clothes, back, cut] = FACES[who]
  return <Drawn name={who} look={{ skin, hair, clothes, cut }} back={back} {...(className && { className })} />
}
