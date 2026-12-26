// Unpacks an archive aside and checks that a server could run on it.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export function unpack(archive: string, into: string) {
  execFileSync('tar', ['-xzf', archive, '-C', into])
  const db = new DatabaseSync(join(into, 'usecord.db'))
  try {
    const one = (sql: string) => db.prepare(sql).get() as Record<string, unknown>
    if (one('PRAGMA integrity_check').integrity_check !== 'ok') throw new Error('La base de datos de la copia está dañada.')
    const files = (db.prepare('SELECT id FROM files').all() as { id: string }[]).map((f) => f.id)
    const missing = files.filter((id) => !existsSync(join(into, 'files', id)))
    if (missing.length) throw new Error(`A la copia le faltan ${missing.length} archivos.`)
    return `${one('SELECT count(*) n FROM users').n} cuentas, ${one('SELECT count(*) n FROM messages').n} mensajes, ${files.length} archivos`
  } finally {
    db.close()
  }
}

export function check(archive: string) {
  const work = mkdtempSync(join(dirname(archive), '.check-'))
  try { return unpack(archive, work) } finally { rmSync(work, { recursive: true, force: true }) }
}
