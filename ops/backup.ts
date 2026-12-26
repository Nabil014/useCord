// Copies the database and the files into one archive, and checks that it can be restored.
//   node ops/backup.ts             one backup now
//   node ops/backup.ts --every 24  one now and then every 24 hours
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as sleep } from 'node:timers/promises'
import { check } from './check.ts'

const data = process.env.DATA_DIR || 'data'
const out = process.env.BACKUP_DIR || 'backups'
const keep = Number(process.env.BACKUP_KEEP) || 14

export function backup() {
  mkdirSync(out, { recursive: true })
  const name = `usecord-${new Date().toISOString().replace(/[:.]/g, '-')}.tar.gz`
  const work = mkdtempSync(join(out, '.work-')) // On the backup disk: the system one may be small.
  const partial = join(out, `.${name}`)
  try {
    // A consistent copy even while the server is writing. The database first: a file
    // uploaded afterwards is only an extra in the copy.
    const db = new DatabaseSync(join(data, 'usecord.db'), { readOnly: true })
    db.prepare('VACUUM INTO ?').run(join(work, 'usecord.db'))
    db.close()
    for (const dir of ['files', 'avatars']) {
      if (existsSync(join(data, dir))) cpSync(join(data, dir), join(work, dir), { recursive: true })
      else mkdirSync(join(work, dir))
    }
    execFileSync('tar', ['-czf', partial, '-C', work, 'usecord.db', 'files', 'avatars'])
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
  const summary = check(partial) // The restore test: an archive that fails it is not kept as a backup.
  renameSync(partial, join(out, name)) // Appears complete or not at all.
  const old = readdirSync(out).filter((f) => /^usecord-.*\.tar\.gz$/.test(f)).sort().slice(0, -keep)
  for (const f of old) rmSync(join(out, f))
  console.log(`Copia ${name} comprobada: ${summary}. Borradas ${old.length} antiguas.`)
  return join(out, name)
}

if (import.meta.main) {
  process.umask(0o077) // Passwords hashes and two-step keys are inside.
  const hours = process.argv.includes('--every') ? Number(process.argv[process.argv.indexOf('--every') + 1]) : 0
  if (!hours) backup()
  else for (;;) {
    while (!existsSync(join(data, 'usecord.db'))) await sleep(2000) // First start: the app creates it.
    try {
      backup()
      await sleep(hours * 3_600_000)
    } catch (error) {
      console.error('La copia de seguridad falló:', error)
      await sleep(600_000) // Retry soon; the monitor warns when the last good one gets old.
    }
  }
}
