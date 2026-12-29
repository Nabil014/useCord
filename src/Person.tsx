import { createContext, useEffect, useId, useRef } from 'react'
import type { CSSProperties } from 'react'
import type { Frame, Member } from '../shared/schema.ts'

/** Opens someone's profile, from wherever their name shows. */
export const ShowProfile = createContext<(userId: string) => void>(() => {})

const COLORS = ['#ff8a3d', '#6cc5ff', '#b7a2ff', '#5fdca0', '#ff9dc0', '#ffd34e', '#ff7364', '#7fd6d6', '#cbe45c', '#e79bff', '#8fb0ff', '#f0b98f']

function preferred(id: string) {
  let hash = 0
  for (const c of id) hash = (hash * 31 + c.charCodeAt(0)) >>> 0
  return hash % COLORS.length
}
let assigned = new Map<string, number>()
let photos = new Map<string, number>()
let states = new Map<string, string>()

/** Gives everyone a color of their own while there are enough; sorted by id so all browsers agree. */
export function assignPeople(people: { id: string; avatar: number; availability: string }[]) {
  states = new Map(people.map((p) => [p.id, p.availability]))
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
/** Small images are pixel art: enlarged without blurring. */
const pixels = (width: number) => (width < 480 ? 'pixels' : '')
/** A decorative image that may be animated. */
export function Moving({ src, still, avatar = false }: { src: string; still?: boolean; avatar?: boolean }) {
  if (still || matchMedia('(prefers-reduced-motion: reduce)').matches) return <Still src={src} avatar={avatar} />
  if (avatar) return <img src={src} alt="" />
  return <img src={src} alt="" onLoad={(e) => { e.currentTarget.className = pixels(e.currentTarget.naturalWidth) }} />
}
/** The first frame only, for those who ask their system for less motion. */
function Still({ src, avatar }: { src: string; avatar: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const image = new Image()
    image.onload = () => {
      const canvas = ref.current
      if (!canvas) return
      if (avatar) {
        const w = image.naturalWidth, h = image.naturalHeight, side = Math.min(w, h)
        canvas.width = canvas.height = Math.min(256, side)
        canvas.getContext('2d')!.drawImage(image, (w - side) / 2, (h - side) / 2, side, side, 0, 0, canvas.width, canvas.height)
        return
      }
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      canvas.className = pixels(image.naturalWidth)
      canvas.getContext('2d')!.drawImage(image, 0, 0)
    }
    image.src = src
    return () => { image.onload = null }
  }, [src, avatar])
  return <canvas ref={ref} />
}
const initial = (name: string) => (name[0] ?? '?').toUpperCase()

export function Avatar({ id, name, online }: { id: string; name: string; online?: boolean }) {
  return <span className={'avatar' + (online ? ' online ' + (states.get(id) ?? '') : '')} style={personStyle(id)} aria-hidden="true">
    {photos.get(id) ? <Moving src={`/api/avatars/${id}?v=${photos.get(id)}`} avatar /> : initial(name)}
  </span>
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
