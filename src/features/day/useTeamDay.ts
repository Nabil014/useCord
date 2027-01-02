import { useEffect, useState } from 'react'
import type { TeamDay } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import type { Subscribe } from '../../lib/events.ts'

/** How the team is going on a day, kept up to date. Asked again at most once a second, however much is going on. */
export function useTeamDay(day: string, subscribe: Subscribe) {
  const [state, setState] = useState<{ day: string; team: TeamDay } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true, timer: ReturnType<typeof setTimeout> | undefined
    const load = () => {
      timer = undefined
      api<TeamDay>('/team/' + day).then((team) => { if (current) { setState({ day, team }); setError('') } }, (e) => { if (current) setError(messageOf(e)) })
    }
    load()
    const stop = subscribe((e) => { if (e.t === 'team-changed' || e.t === 'reconnected') timer ??= setTimeout(load, 1000) })
    return () => { current = false; clearTimeout(timer); stop() }
  }, [day, subscribe])
  return { team: state?.day === day ? state.team : null, error }
}
