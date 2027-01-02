import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moveCaret } from './caret.ts'

test('el cursor sigue junto a lo que escribías', () => {
  assert.equal(moveCaret('hola', 'hola mundo', 4), 4) // After it.
  assert.equal(moveCaret('hola', 'uno\nhola', 4), 8) // Before it.
  assert.equal(moveCaret('hola mundo', 'mundo', 10), 5)
  assert.equal(moveCaret('abc', '', 2), 0)
})
