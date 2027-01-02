import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lookOf } from './faces.ts'

test('cada persona tiene siempre la misma cara, y casi nadie la comparte', () => {
  const ids = Array.from({ length: 40 }, (_, i) => `persona-${i}`), looks = ids.map((id) => lookOf(id))
  assert.deepEqual(lookOf('persona-3'), looks[3])
  assert.ok(new Set(looks.map((l) => JSON.stringify(l))).size > 30)
  assert.ok(looks.every((l) => l.cut !== 3))
})
