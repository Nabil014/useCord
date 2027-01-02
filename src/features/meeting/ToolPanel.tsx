import { TOOLS } from '../../../shared/schema.ts'
import { Button } from '../../ui/Button.tsx'
import { cn } from '../../ui/cn.ts'
import { Icon } from '../../ui/Icon.tsx'
import { Cards } from './Cards.tsx'
import { Notes } from './Notes.tsx'
import { Poll } from './Poll.tsx'
import type { Work } from './useRoomWork.ts'
import type { Tools } from './useTools.ts'

/** The tool on screen, beside the call. Where there is no room for both, or if you ask for it, it covers the call until you hide it, and on a phone the whole screen. */
export function ToolPanel({ channelId, work, tools, me, manage, nameOf }: { channelId: string; work: Work; tools: Tools; me: string; manage: boolean; nameOf: (id: string) => string }) {
  const { tool, wide } = tools
  if (!tool) return null
  return (
    <section aria-label={TOOLS[tool]} className={cn('flex min-h-0 w-85 shrink-0 flex-col rounded-xl bg-side @max-[700px]:absolute @max-[700px]:inset-0 @max-[700px]:z-4 @max-[700px]:w-auto max-md:fixed! max-md:z-20! max-md:rounded-none max-md:pb-[env(safe-area-inset-bottom)]', wide ? 'absolute inset-0 z-4 w-auto' : tool === 'cards' && '@min-[1000px]:w-150')}>
      <header className="flex items-center justify-between gap-2 pt-2 pr-2 pb-1 pl-3.5"><h3 className="text-base font-bold">{TOOLS[tool]}</h3><span className="flex gap-1.5">
        <Button size="sm" aria-pressed={wide} className="@max-[700px]:hidden max-md:hidden" onClick={tools.widen}><Icon name={wide ? 'users' : 'full'} size={16} />{wide ? 'Ver a las personas' : 'Ver completo'}</Button>
        <Button size="sm" onClick={tools.hide}>Ocultar</Button></span></header>
      <div className="@container flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
        {tool === 'notes' ? <Notes key={channelId} channelId={channelId} notes={work.notes} />
          : tool === 'cards' ? <Cards channelId={channelId} cards={work.cards} pending={work.pending} nameOf={nameOf} />
            : <Poll channelId={channelId} poll={work.live?.poll ?? null} me={me} manage={manage} nameOf={nameOf} />}
      </div>
    </section>
  )
}
