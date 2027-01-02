// Writes src/features/chat/emoji/emojiData.ts: every emoji with its name and search words in Spanish, from emojibase-data (MIT).
// It is in the repository, so this is only needed to update it.
import { writeFileSync } from 'node:fs'
import { isEmoji } from '../shared/schema.ts'

const FROM = 'https://cdn.jsdelivr.net/npm/emojibase-data@18.0.0/es/'
/** Newer ones are still an empty box on many computers, and Node 24 doesn't know them. */
const NEWEST = 16
const COMPONENTS = 2 // Skin tones and hair on their own.

interface Source { emoji: string; label: string; tags?: string[]; group?: number; order?: number; version: number; skins?: { emoji: string; tone: number | number[] }[] }
const get = async (file: string) => {
  const res = await fetch(FROM + file, { signal: AbortSignal.timeout(20_000) })
  if (!res.ok) throw new Error(`${file}: respuesta ${res.status}`)
  return res.json()
}
const [all, { groups }] = await Promise.all([get('data.json') as Promise<Source[]>, get('messages.json') as Promise<{ groups: { message: string; order: number }[] }>])

const lines = groups.filter((g) => g.order !== COMPONENTS).map((g) => {
  const list = all.filter((e) => e.group === g.order && e.version <= NEWEST).sort((a, b) => a.order! - b.order!).map((e) => {
    // One per tone: groups of people with a different tone each are left out.
    const skins = [1, 2, 3, 4, 5].flatMap((tone) => e.skins?.find((s) => [s.tone].flat().every((t) => t === tone))?.emoji ?? [])
    for (const one of [e.emoji, ...skins]) if (!isEmoji(one)) throw new Error(`No es un emoji válido: ${one} (${e.label})`)
    const label = e.label.toLowerCase()
    const tags = (e.tags ?? []).filter((t) => !label.includes(t.toLowerCase())).join(' ')
    return skins.length === 5 ? [e.emoji, e.label, tags, skins.join(' ')] : tags ? [e.emoji, e.label, tags] : [e.emoji, e.label]
  })
  return `  [${JSON.stringify(g.message[0]!.toUpperCase() + g.message.slice(1))}, ${JSON.stringify(list)}],`
})
writeFileSync(new URL('../src/features/chat/emoji/emojiData.ts', import.meta.url), `// Written by scripts/emojis.ts from emojibase-data (MIT, © Miles Johnson). Don't edit it by hand.
/** The emoji, its name, more words to find it by and, if it has them, its five skin tones. */
export type Emoji = [emoji: string, label: string, tags?: string, skins?: string]
export const GROUPS: [name: string, emojis: Emoji[]][] = [
${lines.join('\n')}
]
`)
