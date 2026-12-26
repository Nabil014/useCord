// Puts a backup back. Stop the app first. What was there is moved aside, never deleted.
//   node ops/restore.ts                    list the backups
//   node ops/restore.ts usecord-….tar.gz   restore one
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { basename, join } from 'node:path'
import { unpack } from './check.ts'

const data = process.env.DATA_DIR || 'data'
const out = process.env.BACKUP_DIR || 'backups'
const list = existsSync(out) ? readdirSync(out).filter((f) => /^usecord-.*\.tar\.gz$/.test(f)).sort() : []
const asked = process.argv[2]
if (!asked) {
  console.log(list.join('\n') || 'No hay copias.')
  process.exit(0)
}
const running = await fetch(`http://127.0.0.1:${process.env.PORT || 3000}/api/health`).then(() => true, () => false)
if (running) {
  console.error('El servidor sigue en marcha. Detenlo antes de restaurar.')
  process.exit(1)
}

mkdirSync(data, { recursive: true })
const work = mkdtempSync(join(data, '.restore-'))
try {
  const summary = unpack(join(out, basename(asked)), work) // Fails before anything is touched.
  const aside = join(data, `.antes-${new Date().toISOString().replace(/[:.]/g, '-')}`)
  mkdirSync(aside)
  for (const name of ['usecord.db', 'usecord.db-wal', 'usecord.db-shm', 'files', 'avatars']) {
    if (existsSync(join(data, name))) renameSync(join(data, name), join(aside, name))
  }
  for (const name of ['usecord.db', 'files', 'avatars']) cpSync(join(work, name), join(data, name), { recursive: true })
  console.log(`Restaurada: ${summary}. Lo anterior está en ${aside}.`)
} finally {
  rmSync(work, { recursive: true, force: true })
}
