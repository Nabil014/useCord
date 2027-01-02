import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Message } from '../../../shared/schema.ts'
import { excerpt } from '../../lib/text.ts'
import { change, changePins, lengthNote, newSupers } from './messages.ts'

const message = (id: number, text = '', channelId = 'a') => ({ id, text, channelId }) as Message

test('live events change the list once, and only for their channel', () => {
  const list = [message(1), message(2)]
  const added = change(list, 'a', { t: 'message', message: message(3) })
  assert.deepEqual(added.map((m) => m.id), [1, 2, 3])
  assert.equal(change(added, 'a', { t: 'message', message: message(3) }), added)
  assert.equal(change(list, 'a', { t: 'message', message: message(4, '', 'b') }), list)
  assert.equal(change(list, 'a', { t: 'message-updated', message: message(2, 'nuevo') })[1]!.text, 'nuevo')
  assert.deepEqual(change(list, 'a', { t: 'message-deleted', id: 1, channelId: 'a' }).map((m) => m.id), [2])
})

test('pinned messages follow live events, the last one pinned first', () => {
  const pin = (id: number, pinned: number | null, channelId = 'a') => ({ ...message(id, '', channelId), pinned })
  const list = [pin(1, 200), pin(2, 100)]
  const ids = (m: Message) => changePins(list, 'a', { t: 'message-updated', message: m }).map((p) => p.id)
  assert.deepEqual(ids(pin(3, 300)), [3, 1, 2])
  assert.deepEqual(ids(pin(2, 100)), [1, 2]) // Edited: it keeps its place.
  assert.deepEqual(ids(pin(1, null)), [2])
  for (const other of [pin(4, null), pin(4, 400, 'b')]) assert.equal(changePins(list, 'a', { t: 'message-updated', message: other }), list)
  assert.deepEqual(changePins(list, 'a', { t: 'message-deleted', id: 1, channelId: 'a' }).map((p) => p.id), [2])
})

test('the length is mentioned only near the limit, without counting outer spaces', () => {
  assert.equal(lengthNote('a'.repeat(5000)), null)
  assert.equal(lengthNote('a'.repeat(20_000) + '  ')!.over, false)
  assert.equal(lengthNote('a'.repeat(20_001))!.over, true)
})

test('a long search result shows the part that matches', () => {
  assert.equal(excerpt('corto', 'x'), 'corto')
  const part = excerpt('é😀 '.repeat(2000) + 'La Reunión final' + ' z'.repeat(2000), 'reunion')
  assert.ok(part.includes('La Reunión final') && part.length <= 302, part)
  assert.ok(excerpt('a'.repeat(5000), 'archivo').startsWith('aaa'))
})

test('only a super reaction that was not there before bursts', () => {
  const party = (users: string[], supers: string[]) => ({ emoji: '🎉', users, supers })
  assert.deepEqual(newSupers([], [party(['a'], ['a'])]), ['🎉'])
  assert.deepEqual(newSupers([party(['a'], [])], [party(['a'], ['a'])]), ['🎉'])
  assert.deepEqual(newSupers([party(['a'], ['a'])], [party(['a', 'b'], ['a', 'b'])]), ['🎉'])
  assert.deepEqual(newSupers([party(['a'], ['a'])], [party(['a', 'b'], ['a'])]), [])
  assert.deepEqual(newSupers([party(['a', 'b'], ['a', 'b'])], [party(['a'], ['a'])]), [])
})
