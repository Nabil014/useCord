// Which of the room's tools you have open. What a template or a poll needs opens for everyone.
import { useEffect, useState } from 'react'
import { TEMPLATES, type Tool } from '../../../shared/schema.ts'
import type { Going } from './useRoomWork.ts'

/** The whiteboard isn't here: it takes the whole page. */
export type PanelTool = Exclude<Tool, 'board'>
const roomy = () => innerWidth > 1180

export function useTools(live: Going | null | undefined) {
  const [tabs, setTabs] = useState<PanelTool[]>([])
  const [tool, setTool] = useState<PanelTool | null>(null)
  /** It takes the whole call, without the people. */
  const [wide, setWide] = useState(false)
  const open = (t: PanelTool) => { setTabs((all) => (all.includes(t) ? all : [...all, t])); setTool(t) }
  /** On a narrow screen it would cover the call: there it only waits as a tab. */
  const offer = (all: PanelTool[]) => {
    setTabs((now) => [...new Set([...now, ...all])])
    if (roomy() && all[0]) setTool(all[0])
  }
  const template = live?.template, poll = live?.poll && !live.poll.closed ? live.poll.id : undefined
  useEffect(() => { if (template) offer((TEMPLATES[template].tools as Tool[]).filter((t) => t !== 'board')) }, [live?.id, template])
  useEffect(() => { if (poll) offer(['poll']) }, [poll])
  const close = (t: PanelTool) => {
    setTabs(tabs.filter((x) => x !== t))
    if (tool === t) setTool(null)
  }
  return { tabs, tool, wide, widen: () => setWide(!wide), open, close, toggle: (t: PanelTool) => setTool(tool === t ? null : t), hide: () => setTool(null) }
}
export type Tools = ReturnType<typeof useTools>
