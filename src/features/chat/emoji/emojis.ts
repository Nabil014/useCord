import { fold } from '../../../lib/text.ts'
import { GROUPS, type Emoji } from './emojiData.ts'

export const TONES = ['Original', 'Claro', 'Claro medio', 'Medio', 'Oscuro medio', 'Oscuro']

/** The emoji in that skin tone, if it has them. 0 is the original. */
export const inTone = ([emoji, , , skins]: Emoji, tone: number) => skins?.split(' ')[tone - 1] ?? emoji

const words = (s: string) => fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/** Those with a word that starts like each one searched, the closest names first. A pasted emoji finds itself. */
export function findEmojis(q: string): Emoji[] {
  const wanted = words(q)
  if (!wanted.length) {
    const pasted = q.trim()
    return pasted ? GROUPS.flatMap(([, list]) => list.filter((e) => e[0] === pasted || e[3]?.split(' ').includes(pasted))) : []
  }
  const found: { emoji: Emoji; far: number }[] = []
  for (const [, list] of GROUPS) for (const emoji of list) {
    const label = words(emoji[1])
    const rest = words(emoji[2] ?? '')
    if (!wanted.every((w) => label.some((x) => x.startsWith(w)) || rest.some((x) => x.startsWith(w)))) continue
    const whole = label.includes(wanted[0]!) || rest.includes(wanted[0]!)
    found.push({ emoji, far: label[0]!.startsWith(wanted[0]!) ? 0 : whole ? 1 : 2 })
  }
  return found.sort((a, b) => a.far - b.far).map((f) => f.emoji)
}
