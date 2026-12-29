import assert from 'node:assert/strict'
import { test } from 'node:test'
import { typingText } from '../src/typing.ts'

test('names who is writing, however many there are', () => {
  assert.equal(typingText([]), '')
  assert.equal(typingText(['Ana']), 'Ana está escribiendo…')
  assert.equal(typingText(['Ana', 'Beto']), 'Ana y Beto están escribiendo…')
  assert.equal(typingText(['Ana', 'Beto', 'Caro']), 'Ana, Beto y Caro están escribiendo…')
  assert.equal(typingText(['Ana', 'Beto', 'Caro', 'Dani']), 'Varias personas están escribiendo…')
})
