import type { ReactNode } from 'react'

/** Notes to read: `# ` is a title and `- ` a point of a list. */
export function NotesText({ text }: { text: string }) {
  const out: ReactNode[] = []
  let points: string[] = []
  const flush = () => { if (points.length) { const all = points; points = []; out.push(<ul key={out.length} className="grid list-disc gap-1 pl-5">{all.map((p, i) => <li key={i}>{p}</li>)}</ul>) } }
  for (const line of text.split('\n')) {
    if (line.startsWith('- ')) { points.push(line.slice(2)); continue }
    flush()
    if (line.startsWith('# ')) out.push(<h4 key={out.length} className="font-bold">{line.slice(2)}</h4>)
    else if (line.trim()) out.push(<p key={out.length}>{line}</p>)
  }
  flush()
  return <div className="grid gap-2 wrap-anywhere">{out}</div>
}
