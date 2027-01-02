import type { Context } from '../../core/context.ts'

/** Every so often: takes out whoever lost access and closes the temporary rooms left empty. Returns how to stop it. */
export function startSweep({ options, all, clients, enforceRooms, transcripts, meetings, emptySince, deleteChannel, guests, inRoom, accessChanged }: Context) {
  const { sweepMs = 10_000, temporaryGraceMs = 60_000, guestGraceMs = 30_000 } = options
  let sweeping = false, stopped = false
  const sweep = setInterval(async () => {
    if (sweeping) return
    sweeping = true
    try {
      await enforceRooms()
      if (stopped) return // Closed meanwhile.
      transcripts.watch()
      meetings.watch()
      let gone = false
      for (const [id, people] of guests) {
        for (const [userId, last] of people) {
          if (inRoom(id, userId)) people.set(userId, Date.now())
          else if (Date.now() - last >= guestGraceMs) { people.delete(userId); gone = true }
        }
        if (!people.size) guests.delete(id)
      }
      if (gone) await accessChanged()
      for (const { id } of all<{ id: string }>('SELECT id FROM channels WHERE temporary = 1')) {
        if ([...clients()].some((ws) => ws.voice === id)) { emptySince.delete(id); continue }
        const since = emptySince.get(id) ?? Date.now() // After a restart the wait starts again.
        emptySince.set(id, since)
        if (Date.now() - since >= temporaryGraceMs) await deleteChannel(id)
      }
    } catch (e) {
      if (!stopped) console.error(e)
    } finally {
      sweeping = false
    }
  }, sweepMs)
  return () => { stopped = true; clearInterval(sweep) }
}
