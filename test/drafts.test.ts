import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { clearDrafts, onReturn, readDraft, saveDraft, sending } from '../src/drafts.ts'

// Enough of the browser's storage: its methods stay out of Object.keys, as in a browser.
beforeEach(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: Object.create({
      getItem(this: Record<string, string>, key: string) { return this[key] ?? null },
      setItem(this: Record<string, string>, key: string, value: string) { this[key] = value },
      removeItem(this: Record<string, string>, key: string) { delete this[key] },
    }),
  })
})

test('one draft for each person and conversation, gone when emptied', () => {
  saveDraft('ana', 'general', 'hola')
  saveDraft('ana', 'otro', 'adiós')
  assert.equal(readDraft('ana', 'general'), 'hola')
  assert.equal(readDraft('ana', 'otro'), 'adiós')
  assert.equal(readDraft('beto', 'general'), '')
  saveDraft('ana', 'general', '')
  assert.deepEqual(Object.keys(localStorage), ['draft:ana:otro'])
})

test('a message that fails goes back, to the chat on screen or to its draft', () => {
  const back: string[] = []
  const fail = sending('ana', 'general', 'primero')
  const close = onReturn('ana', 'general', (text) => back.push(text))
  fail()
  assert.deepEqual(back, ['primero'])
  close()
  saveDraft('ana', 'general', 'después')
  fail()
  assert.equal(readDraft('ana', 'general'), 'primero\ndespués')
})

test('signing out removes the drafts and nothing else, also for messages still on their way', () => {
  localStorage.setItem('perPage', '9')
  saveDraft('ana', 'general', 'hola')
  const fail = sending('ana', 'general', 'en camino')
  clearDrafts()
  fail()
  assert.deepEqual(Object.keys(localStorage), ['perPage'])
})

test('a browser that refuses to store does not break the chat', () => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => { throw new Error('bloqueado') } })
  saveDraft('ana', 'general', 'hola')
  assert.equal(readDraft('ana', 'general'), '')
  clearDrafts()
})
