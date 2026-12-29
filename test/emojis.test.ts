// The emoji picker's list and its search.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isEmoji, REACTIONS } from '../shared/schema.ts'
import { GROUPS } from '../src/emojiData.ts'
import { findEmojis, inTone, TONES } from '../src/emojis.ts'

const all = GROUPS.flatMap(([, list]) => list)

test('the server accepts every emoji offered, in every skin tone', () => {
  assert.ok(all.length > 1800, String(all.length))
  for (const e of all) for (const tone of TONES.keys()) assert.ok(isEmoji(inTone(e, tone)), e[1])
  assert.equal(new Set(all.map((e) => e[0])).size, all.length)
  for (const emoji of REACTIONS) assert.ok(all.some((e) => e[0] === emoji), emoji)
})

test('searching by name, without accents, or pasting one', () => {
  const first = (q: string) => findEmojis(q).slice(0, 12).map((e) => e[0])
  assert.ok(first('pato').includes('🦆'))
  assert.ok(first('CORAZON rojo').includes('❤️'))
  assert.ok(first('argentina').includes('🇦🇷'))
  assert.deepEqual(first(' 🦆 '), ['🦆'])
  assert.deepEqual(first('👍🏽'), ['👍'])
  assert.deepEqual([first('zzzz'), first(' ')], [[], []])
})

test('skin tones only change those that have them', () => {
  const by = (emoji: string) => all.find((e) => e[0] === emoji)!
  assert.deepEqual([inTone(by('👍'), 0), inTone(by('👍'), 3), inTone(by('🦆'), 3)], ['👍', '👍🏽', '🦆'])
})
