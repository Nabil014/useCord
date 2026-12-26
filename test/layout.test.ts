import assert from 'node:assert/strict'
import { test } from 'node:test'
import { columns, keepOrder, promote } from '../src/layout.ts'

test('order is stable as people come and go', () => {
  assert.deepEqual(keepOrder(['a', 'b', 'c'], ['d', 'c', 'a']), ['a', 'c', 'd'])
})
test('a speaker off the first page replaces the quietest there', () => {
  assert.deepEqual(promote(['a', 'b', 'c', 'd'], ['d'], { a: 5, b: 2 }, 2), ['a', 'd', 'c', 'b'])
  assert.deepEqual(promote(['a', 'b', 'c'], ['a'], {}, 2), ['a', 'b', 'c'])
  assert.deepEqual(promote(['a', 'b', 'c'], ['a', 'b', 'c'], {}, 2), ['a', 'b', 'c'])
})
test('columns fit the space', () => {
  assert.equal(columns(1, 1600, 900), 1)
  assert.equal(columns(16, 1600, 900), 4)
  assert.equal(columns(4, 300, 900), 1)
})
