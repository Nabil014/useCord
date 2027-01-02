// Telling someone something and your report, always in sight at the top of the menu.
import { edit } from '../store/actions.ts'
import { Button } from '../ui/Button.tsx'
import { Icon } from '../ui/Icon.tsx'

export const Ask = () => (
  <div className="mx-3 mb-2.5 flex shrink-0 gap-2">
    <Button size="sm" look="primary" className="flex-1 px-2" onClick={() => edit({ kind: 'ask' })}><Icon name="news" size={17} />Avisar</Button>
    <Button size="sm" className="px-3" onClick={() => edit({ kind: 'report' })}><Icon name="report" size={17} />Mi reporte</Button>
  </div>
)
