import { randomBytes, randomUUID } from 'node:crypto'
import { DAY } from './crypto.ts'
import type { Db } from './db.ts'

/** What a new server starts with. Returns the code for its first account, if it has none. */
export function seed({ one, run }: Db) {
  if (!one('SELECT 1 FROM channels')) {
    const seed = 'INSERT INTO channels (id, name, type, created, position) VALUES (?,?,?,?,?)'
    run(seed, randomUUID(), 'general', 'text', Date.now(), 0)
    run(seed, randomUUID(), 'Sala principal', 'voice', Date.now(), 1)
  }
  // The first account needs an invite too, so a fresh public server can't be claimed by a stranger.
  let firstInvite: string | null = null
  if (!one('SELECT 1 FROM users')) {
    run('DELETE FROM invites WHERE admin = 1')
    firstInvite = randomBytes(9).toString('base64url')
    run('INSERT INTO invites (code, uses_left, expires, admin) VALUES (?,1,?,1)', firstInvite, Date.now() + 7 * DAY)
  }
  return firstInvite
}
