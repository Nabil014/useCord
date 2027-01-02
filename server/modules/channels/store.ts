import type { Realtime } from '../../core/realtime.ts'
import type { Db } from '../../core/db.ts'
import type { RoomServiceClient } from 'livekit-server-sdk'

interface Deps {
  db: Db
  realtime: Realtime
  rooms: RoomServiceClient
  removeFile: (id: string | null) => Promise<void>
}

export function createChannels({ db: { all, run }, realtime: { sendLayout }, rooms, removeFile }: Deps) {
  const emptySince = new Map<string, number>()
  const deleteChannel = async (id: string) => {
    const files = all<{ id: string }>(`SELECT mf.file_id id FROM message_files mf JOIN messages m ON m.id = mf.message_id WHERE m.channel_id = ?
      UNION ALL SELECT file_id FROM board_images WHERE channel_id = ?`, id, id)
    // A temporary room goes by itself: those who met in it keep what is left. One that is deleted takes everything.
    run('DELETE FROM meetings WHERE channel_id = ? AND NOT EXISTS (SELECT 1 FROM channels WHERE id = ? AND temporary = 1)', id, id)
    run('DELETE FROM channels WHERE id = ?', id)
    emptySince.delete(id)
    sendLayout()
    for (const f of files) await removeFile(f.id)
    await rooms.deleteRoom(id).catch(() => {}) // Nobody was in it.
  }

  return { emptySince, deleteChannel }
}
