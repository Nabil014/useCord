// Downloads the speech engine and the Spanish model that calls are transcribed with, into vendor/tinyasr (not in git).
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { TINYASR_COMMIT, TINYASR_FILES } from '../shared/transcription.ts'

const dir = resolve(import.meta.dirname, '../vendor/tinyasr')
const sha = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')

for (const [file, expected] of Object.entries(TINYASR_FILES)) {
  const path = join(dir, file)
  if (await readFile(path).then((data) => sha(data) === expected, () => false)) { console.log('ya está', file); continue }
  const res = await fetch(`https://raw.githubusercontent.com/dkaraush/tinyasr/${TINYASR_COMMIT}/${file}`)
  if (!res.ok) throw new Error(`No se pudo descargar ${file}: ${res.status}`)
  const data = new Uint8Array(await res.arrayBuffer())
  if (sha(data) !== expected) throw new Error(`${file} no coincide con la huella esperada: no se guarda.`)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, data)
  console.log('descargado', file)
}
console.log('Transcripción lista. Si el servidor ya estaba en marcha, no hace falta reiniciarlo.')
