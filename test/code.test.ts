import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openBlock, pieces } from '../shared/code.ts'

test('blocks keep their indentation and language', () => {
  assert.deepEqual(pieces('mira:\n```ts\n  const a = `x`\n```\nlisto'), [
    { kind: 'text', text: 'mira:' },
    { kind: 'block', text: '  const a = `x`', lang: 'ts' },
    { kind: 'text', text: 'listo' },
  ])
  assert.deepEqual(pieces('```npm test```'), [{ kind: 'block', text: 'npm test' }])
})

test('inline code, and fences that are not code', () => {
  assert.deepEqual(pieces('usa `npm ci` ya'), [{ kind: 'text', text: 'usa ' }, { kind: 'inline', text: 'npm ci' }, { kind: 'text', text: ' ya' }])
  for (const text of ['un ` suelto', '```sin cerrar', '``````']) assert.deepEqual(pieces(text), [{ kind: 'text', text }])
})

test('an open block is noticed', () => {
  assert.equal(openBlock('```js\nlet a'), true)
  assert.equal(openBlock('```a``` y'), false)
})
