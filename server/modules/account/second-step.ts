import type { Realtime } from '../../core/realtime.ts'
import type { Db } from '../../core/db.ts'

export function createSecondStep({ run }: Db, { membersChanged }: Realtime) {
  const removeSecondStep = (userId: string) => {
    run('UPDATE users SET totp = NULL, totp_pending = NULL, totp_used = 0 WHERE id = ?', userId)
    run('DELETE FROM backup_codes WHERE user_id = ?', userId)
    membersChanged()
  }
  return { removeSecondStep }
}
