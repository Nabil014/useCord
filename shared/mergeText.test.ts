import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mergeText } from './mergeText.ts'

test('une lo que dos personas escriben a la vez', () => {
  assert.equal(mergeText('uno\ndos\n', 'uno\ndos\ntres\n', 'cero\nuno\ndos\n'), 'cero\nuno\ndos\ntres\n')
  assert.equal(mergeText('uno\ndos\n', 'cero\nuno\ndos\n', 'uno\ndos\ntres\n'), 'cero\nuno\ndos\ntres\n')
  assert.equal(mergeText('a b c', 'a c', 'a b c d'), 'a c d')
})
test('sin cambios de uno, queda lo del otro', () => {
  assert.equal(mergeText('x', 'x', 'y'), 'y')
  assert.equal(mergeText('x', 'y', 'x'), 'y')
  assert.equal(mergeText('x', 'y', 'y'), 'y')
})
test('en el mismo sitio se conserva lo escrito por los dos', () => {
  assert.equal(mergeText('', 'Hola', 'Adiós'), 'HolaAdiós')
  assert.equal(mergeText('el gato', 'el gato negro', 'el gato blanco'), 'el gato negro blanco')
  const both = mergeText('un texto largo', 'un largo', 'un tema largo')
  assert.ok(both.startsWith('un') && both.endsWith('largo') && both.includes('m'), both)
})
