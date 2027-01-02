// The folders only know those before them, and a feature uses another through its index. See «Estructura de la web» in the README.
import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { test } from 'node:test'

const LAYERS = ['lib', 'ui', 'store', 'features', 'layout', 'app']

/** What is wrong with a file that imports another, both from `src/`. */
function problem(from: string, to: string) {
  const [layer, feature] = from.split('/'), [target, other, ...rest] = to.split('/')
  if (!target || LAYERS.indexOf(target) < 0) return ''
  if (LAYERS.indexOf(target) > LAYERS.indexOf(layer!)) return `${layer}/ no puede usar ${target}/`
  if (target === 'features' && !(layer === 'features' && feature === other) && !/^index\.tsx?$/.test(rest.join('/'))) return `usa features/${other} por dentro, no por su index`
  return ''
}

test('cada carpeta de la web solo usa las que puede', () => {
  const found: string[] = []
  for (const file of globSync('src/*/**/*.{ts,tsx}')) {
    for (const [, path] of readFileSync(file, 'utf8').matchAll(/(?:from |import\(|import |new URL\()'(\.[^']+)'/g)) {
      const from = relative('src', file), to = relative('src', join(dirname(file), path!))
      const wrong = problem(from.replaceAll('\\', '/'), to.replaceAll('\\', '/'))
      if (wrong) found.push(`${from}: ${wrong} (${path})`)
    }
  }
  assert.deepEqual(found, [])
})

test('reconoce lo que no está permitido', () => {
  assert.match(problem('lib/a.ts', 'ui/Icon.tsx'), /no puede/)
  assert.match(problem('features/chat/Chat.tsx', 'features/call/Call.tsx'), /por dentro/)
  assert.equal(problem('features/chat/Chat.tsx', 'features/call/index.ts'), '')
  assert.equal(problem('features/chat/Chat.tsx', 'features/chat/emoji/emojis.ts'), '')
})
