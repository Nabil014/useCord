import type { Context } from '../../core/context.ts'

/** Every so often: takes out whoever lost access and closes the temporary rooms left empty. Returns how to stop it. */
export function startSweep({ options, all, clients, enforceRooms, transcripts, emptySince, deleteChannel }: Context) {
  const { sweepMs = 10_000, temporaryGraceMs = 60_000 } = options
  let sweeping = false
  const sweep = setInterval(async () => {
    if (sweeping) return
    sweeping = true
    try {
      await enforceRooms()
      transcripts.watch()
      for (const { id } of all<{ id: string }>('SELECT id FROM channels WHERE temporary = 1')) {
        if ([...clients()].some((ws) => ws.voice === id)) { emptySince.delete(id); continue }
        const since = emptySince.get(id) ?? Date.now() // After a restart the wait starts again.
        emptySince.set(id, since)
        if (Date.now() - since >= temporaryGraceMs) await deleteChannel(id)
      }
    } catch (e) {
      console.error(e)
    } finally {
      sweeping = false
    }
  }, sweepMs)
  return () => clearInterval(sweep)
}
