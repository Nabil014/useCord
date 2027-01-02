// The made-up people of the landing page.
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
  return (
    <svg data-face={who} className={className} viewBox="35 6 90 90" aria-hidden="true">
      <path fill={back} d="M0 0h160v104H0z" />
      {cut === 1 && <path d="M57 52c0-34 46-34 46 0l3 34H54z" fill={hair} />}
      {cut === 2 && <circle cx="80" cy="17" r="10" fill={hair} />}
      <path d="M36 104c0-24 20-28 44-28s44 4 44 28z" fill={clothes} />
      <path d="M71 62h18v15c0 9-18 9-18 0z" fill={skin} /><path d="M71 66c4 6 14 6 18 0v5c-5 5-13 5-18 0z" fill="#0002" />
      <ellipse cx="80" cy="50" rx="19" ry="22" fill={skin} />
      {cut === 3 ? <><path d="M59 44c0-27 42-27 42 0-4-9-9-12-21-12s-17 3-21 12z" fill={hair} /><path d="M61 53c1 24 37 24 38 0-3 8-8 9-19 9s-16-1-19-9z" fill={hair} /></>
        : <path d="M58 48c-3-34 47-35 44 0-3-10-9-15-17-16-9 6-21 7-27 16z" fill={hair} />}
      <circle cx="73" cy="50" r="2" fill="#201715" /><circle cx="87" cy="50" r="2" fill="#201715" />
      <path d={`M74 ${cut === 3 ? 61 : 60}q6 5 12 0`} stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    </svg>
  )
}
