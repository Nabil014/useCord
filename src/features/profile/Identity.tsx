// How a person looks on their card: banner, frame, name and colors.
import { useId, type CSSProperties } from 'react'
import type { Frame, Member } from '../../../shared/schema.ts'
import { personStyle } from '../../lib/people.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { Moving } from '../../ui/Moving.tsx'

/** The class and colors of a profile card. Only the card changes: names and calls keep the color that tells people apart. */
export const themeOf = (m: Member) => ({
  className: ' tinted' + (m.color ? ' themed' : ''),
  style: { ...personStyle(m.id), ...(m.color && { '--one': m.color, '--two': m.accent ?? m.color }) } as CSSProperties,
})

export const bannerOf = (m: Member) => (m.banner ? `/api/banners/${m.id}?v=${m.banner}` : '')

/** `src` shows another image in its place, before saving it. */
export function Banner({ member, src = bannerOf(member) }: { member: Member; src?: string }) {
  return <div className="banner" aria-hidden="true">{src && <Moving key={src} src={src} />}</div>
}

/** What surrounds the photo on a profile. «Cordón» is the logo's cord: open where the dot goes. */
export function Ring({ frame, stroke }: { frame: Frame; stroke: string }) {
  if (frame === 'cord') return <path d="M113.2 48.7A54.5 54.5 0 1 1 71.3 6.7" stroke={stroke} strokeWidth="6" strokeLinecap="round" />
  if (frame === 'pixel') return <circle cx="60" cy="60" r="54" stroke={stroke} strokeWidth="8" strokeDasharray="8.48 5.657" />
  if (frame !== 'orbit') return null
  return <>
    <circle cx="60" cy="60" r="51.5" stroke={stroke} strokeWidth="2.5" />
    <g className="orbit">
      <circle cx="60" cy="60" r="56.5" stroke={stroke} strokeWidth="1.5" strokeDasharray="70 48" />
      <circle cx="60" cy="3.5" r="4.5" fill={stroke} /><circle cx="17" cy="96.5" r="3" fill={stroke} />
    </g>
  </>
}

/** The photo as it looks on a profile card: large, with its frame and the dot of whoever is connected. */
export function Framed({ member: m, online }: { member: Member; online?: boolean }) {
  const id = useId()
  return (
    <span className="framed" aria-hidden="true">
      <Avatar id={m.id} name={m.name} />
      <svg viewBox="0 0 120 120" fill="none">
        <linearGradient id={id} x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse"><stop className="from" /><stop className="to" offset="1" /></linearGradient>
        <Ring frame={m.frame} stroke={`url(#${id})`} />
        {online && <><circle className="hole" cx="98.5" cy="21.5" r="12.5" /><circle className={'dot ' + m.availability} cx="98.5" cy="21.5" r="8" /></>}
      </svg>
    </span>
  )
}

/** The name as its owner chose to draw it. Only on profile cards. */
export function Lettered({ member: m }: { member: Member }) {
  return <strong className={'lettered ' + m.lettering}>{m.name}</strong>
}

/** Banner, photo and name: the top of every profile. */
export function Identity({ member, online, note, banner }: { member: Member; online?: boolean; note?: string; banner?: string }) {
  return <>
    <Banner member={member} src={banner} />
    <div className="identity">
      <Framed member={member} online={online} />
      <Lettered member={member} />
      {note && <p className="availability">{note}</p>}
    </div>
  </>
}
