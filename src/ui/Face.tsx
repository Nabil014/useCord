import type { Look } from '../lib/faces.ts'

/** A drawn face. Without `back`, what is behind it shows. */
export function Face({ look: { skin, hair, clothes, cut }, back, name, className }: { look: Look; back?: string; name?: string; className?: string }) {
  return (
    <svg data-face={name} className={className} viewBox="35 6 90 90" aria-hidden="true">
      {back && <path fill={back} d="M0 0h160v104H0z" />}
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
