import { useCallback, useState } from 'react'
import { messageOf } from '../../lib/api.ts'

/** Uses the microphone, the camera or the screen: one thing at a time, and says why it could not. */
export type Act = (work: () => Promise<unknown>, what: string) => Promise<void>

export function useAct(onError: (message: string) => void, redraw: () => void): { busy: boolean; act: Act } {
  const [busy, setBusy] = useState(false)
  const act = useCallback<Act>(async (work, what) => {
    setBusy(true)
    onError('')
    try { await work() } catch (e) {
      const denied = e instanceof Error && e.name === 'NotAllowedError'
      if (!(what === 'la pantalla' && denied)) { // The person closed the picker.
        onError(denied ? `El navegador no tiene permiso para usar ${what}.` : `No se pudo usar ${what}: ${messageOf(e)}`)
      }
    }
    setBusy(false)
    redraw()
  }, [])
  return { busy, act }
}
