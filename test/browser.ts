// Runs the browser tests, several at once: all of them, or `npm run test:e2e -- chat call` for some.
// JOBS=1 runs them one by one; SHOTS=folder keeps screenshots; HEADED=1 shows Chrome.
import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'

const all = readdirSync('test/browser').filter((f) => f.endsWith('.ts')).map((f) => f.slice(0, -3)).sort()
const asked = process.argv.slice(2), unknown = asked.filter((name) => !all.includes(name))
if (unknown.length) {
  console.error(`No existe: ${unknown.join(', ')}. Hay: ${all.join(', ')}.`)
  process.exit(1)
}
if (!existsSync('dist/index.html')) {
  console.error('Falta compilar la web: npm run build.')
  process.exit(1)
}
const jobs = Math.max(1, Number(process.env.JOBS) || 3)
const queue = asked.length ? asked : all, failed: string[] = []
const total = queue.length, started = Date.now()

const run = (name: string) => new Promise<void>((done) => {
  const from = Date.now()
  const child = spawn(process.execPath, [`test/browser/${name}.ts`], { stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (text: string) => { output += text })
  child.on('close', (code) => {
    if (code !== 0) failed.push(name)
    console.log(`\n${code === 0 ? '✔' : '✖'} ${name} (${Math.round((Date.now() - from) / 1000)} s)\n${output.trimEnd()}`)
    done()
  })
})
const worker = async () => { for (let name = queue.shift(); name; name = queue.shift()) await run(name) }
await Promise.all(Array.from({ length: jobs }, worker))

console.log(`\n${total - failed.length} de ${total} pruebas de navegador en ${Math.round((Date.now() - started) / 1000)} s`)
if (failed.length) {
  console.error(`Fallaron: ${failed.join(', ')}. Repite solo esas: npm run test:e2e -- ${failed.join(' ')}`)
  process.exit(1)
}
