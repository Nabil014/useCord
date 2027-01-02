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
    run('DELETE FROM channels WHERE id = ?', id)
    emptySince.delete(id)
    sendLayout()
    for (const f of files) await removeFile(f.id)
    await rooms.deleteRoom(id).catch(() => {}) // Nobody was in it.
  }

  return { emptySince, deleteChannel }
}
