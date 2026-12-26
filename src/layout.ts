// Which people get a camera tile. Big calls are paged, and only the visible page is downloaded.

/** Keeps everyone's place stable; newcomers go last, people who left disappear. */
export function keepOrder(order: string[], present: string[]) {
  const here = new Set(present), known = new Set(order)
  return [...order.filter((id) => here.has(id)), ...present.filter((id) => !known.has(id))]
}

/** Someone talking off the first page takes the place of whoever there has been quiet the longest. */
export function promote(order: string[], speaking: string[], lastSpoke: Record<string, number>, pageSize: number) {
  const next = [...order]
  for (const id of speaking) {
    const from = next.indexOf(id)
    if (from < pageSize) continue
    let quietest = -1
    for (let i = 0; i < pageSize; i++) {
      if (speaking.includes(next[i]!)) continue
      if (quietest < 0 || (lastSpoke[next[i]!] ?? 0) < (lastSpoke[next[quietest]!] ?? 0)) quietest = i
    }
    if (quietest < 0) break
    ;[next[quietest], next[from]] = [next[from]!, next[quietest]!]
  }
  return next
}

/** How wide each 16:9 tile can be so that all of them fit, with the grid's 10 px gaps. */
export function tileWidth(count: number, width: number, height: number, gap = 10) {
  const cols = columns(count, width, height), rows = Math.ceil(count / cols)
  return Math.max(1, Math.floor(Math.min((width - gap * (cols - 1)) / cols, ((height - gap * (rows - 1)) / rows) * (16 / 9))))
}

/** The column count that makes 16:9 tiles largest in the space there is. */
export function columns(count: number, width: number, height: number) {
  let best = 1, bestWidth = 0
  for (let cols = 1; cols <= count; cols++) {
    const rows = Math.ceil(count / cols)
    const tile = Math.min(width / cols, (height / rows) * (16 / 9))
    if (tile > bestWidth) { best = cols; bestWidth = tile }
  }
  return best
}
