// The last things said, over the call. Your own words appear as you say them.
import { personStyle } from '../../lib/people.ts'
import type { Line } from './useLive.ts'

/** How long a finished sentence stays. */
const STAYS = 8000

export function Subtitles({ lines, now, draft, userId, nameOf }: { lines: Line[]; now: number; draft: string; userId: string; nameOf: (id: string) => string }) {
  const recent = lines.filter((l) => now - l.heard < STAYS).slice(draft ? -1 : -2)
  if (!recent.length && !draft) return null
  const row = (who: string, text: string, key: string) => <p key={key} style={personStyle(who)} className="max-w-[min(680px,100%)] rounded-lg bg-black/85 px-3 py-1.5 text-center text-base wrap-anywhere text-white"><b className="mr-1 text-(--person-text)">{nameOf(who)}</b> {text}</p>
  return (
    // Not read aloud: you are already hearing the call. The panel has it all to read.
    <div className="pointer-events-none absolute inset-x-0 bottom-2 z-3 grid justify-items-center gap-1 px-3" aria-hidden="true">
      {recent.map((l) => row(l.userId, l.text, `${l.userId}-${l.at}`))}
      {draft && row(userId, draft, 'draft')}
    </div>
  )
}
