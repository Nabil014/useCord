import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Message } from '../shared/schema.ts'
import { change } from '../src/messages.ts'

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
