import assert from 'node:assert/strict'
import { test } from 'node:test'
import { whereIs } from './where.ts'

const beto = { id: 'b', availability: 'available' as const, focus: null }
const nobody = { online: ['b'], voice: {}, busy: {} }
const open = () => true

test('dónde está la otra persona decide qué se puede hacer', () => {
  assert.equal(whereIs(beto, nobody, null, open), 'free')
  assert.equal(whereIs(beto, nobody, 'sala', open), 'free')
  assert.equal(whereIs(beto, { ...nobody, online: [] }, null, open), 'away')
  assert.equal(whereIs({ ...beto, availability: 'away' }, nobody, null, open), 'away')
  assert.equal(whereIs({ ...beto, focus: 1 }, { ...nobody, voice: { b: 'sala' } }, null, open), 'quiet')
  assert.equal(whereIs({ ...beto, availability: 'dnd' }, nobody, null, open), 'quiet')
  assert.equal(whereIs(beto, { ...nobody, voice: { b: 'sala' } }, null, open), 'room')
  assert.equal(whereIs(beto, { ...nobody, voice: { b: 'sala' } }, 'otra', open), 'talking')
  assert.equal(whereIs(beto, { ...nobody, busy: { b: 'room' } }, null, open), 'door')
  assert.equal(whereIs(beto, { ...nobody, busy: { b: 'call' } }, null, open), 'talking')
})

test('en la misma sala no hace falta llamar, aunque esté en concentración', () => {
  assert.equal(whereIs({ ...beto, focus: 1 }, { ...nobody, voice: { b: 'sala' } }, 'sala', open), 'here')
})
