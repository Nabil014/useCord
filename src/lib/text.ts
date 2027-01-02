// Looking inside what people write.
export const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/** The part of a long text around what was searched, so the match is visible. */
export function excerpt(text: string, q: string) {
  if (text.length <= 300) return text
  // Folded one character at a time, to know where each one was.
  let folded = ''
  const from: number[] = []
  let at = 0
  for (const c of text) {
    const f = fold(c)
    for (let i = 0; i < f.length; i++) from.push(at)
    folded += f
    at += c.length
  }
  const start = Math.max(0, (from[folded.indexOf(fold(q))] ?? 0) - 60)
  return (start ? '…' : '') + text.slice(start, start + 300) + (start + 300 < text.length ? '…' : '')
}
