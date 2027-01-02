import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { Db } from '../../core/db.ts'

export function createFiles({ run }: Db, filesDir: string) {
  const removeFile = async (id: string | null) => {
    if (!id) return
    run('DELETE FROM files WHERE id = ?', id)
    await rm(join(filesDir, id), { force: true })
  }
  return { removeFile }
}
