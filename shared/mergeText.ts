// Two people writing in the same text: each one's change is made over the other's, and nothing written is lost.

/** The one stretch of `from` that is different in `to`. */
function change(from: string, to: string) {
  const most = Math.min(from.length, to.length)
  let start = 0, same = 0
  while (start < most && from[start] === to[start]) start++
  while (same < most - start && from[from.length - 1 - same] === to[to.length - 1 - same]) same++
  return { start, end: from.length - same, text: to.slice(start, to.length - same) }
}

/** Both start from `base`. Where they touch the same place, `theirs` goes first and `mine` after it. */
export function mergeText(base: string, theirs: string, mine: string) {
  if (mine === base || mine === theirs) return theirs
  if (theirs === base) return mine
  const t = change(base, theirs), m = change(base, mine)
  if (m.end < t.start || (m.end === t.start && m.start < m.end)) return theirs.slice(0, m.start) + m.text + theirs.slice(m.end)
  const moved = t.text.length - (t.end - t.start)
  if (m.start >= t.end) return theirs.slice(0, m.start + moved) + m.text + theirs.slice(m.end + moved)
  const start = Math.min(t.start, m.start), end = Math.max(t.end, m.end)
  return base.slice(0, start) + base.slice(start, t.start) + t.text + base.slice(t.end, end) + m.text + base.slice(end)
}
