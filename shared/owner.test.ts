import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ownerOf } from './owner.ts'

const people = [{ id: 'a', name: 'Ana Ruiz' }, { id: 'b', name: 'Beto' }, { id: 'j', name: 'José' }, { id: 'a2', name: 'Ana Gil' }]
test('reconoce a quién le toca por su nombre', () => {
  assert.equal(ownerOf('Beto: revisar el contrato', people), 'b')
  assert.equal(ownerOf('Jose enviará la propuesta el viernes', people), 'j')
  assert.equal(ownerOf('Ana Gil llama al cliente', people), 'a2')
})
test('sin nombre, o con varios, no es de nadie', () => {
  assert.equal(ownerOf('Revisar el contrato', people), null)
  assert.equal(ownerOf('Beto y José preparan la demo', people), null)
  assert.equal(ownerOf('Ana llama al cliente', people), null)
  assert.equal(ownerOf('Comprar un alfabeto', people), null)
})
