// The engine gives words one by one; the transcript is written in sentences.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSentences, type Sentence, type Word } from '../src/transcription/sentences.ts'

const words = (text: string, from = 0): Word[] => text.split(' ').map((t, i) => ({ text: t, start: from + i, end: from + i + 0.5 }))
function collect() {
  const out: Sentence[] = []
  return { out, sentences: createSentences((s) => out.push(s)) }
}

test('a sentence ends with its punctuation, keeping when it started', () => {
  const { out, sentences } = collect()
  sentences.add([{ type: 'commit', words: words('Hola a todos. ¿Alguien') }])
  assert.deepEqual(out, [{ text: 'Hola a todos.', start: 0 }])
  sentences.add([{ type: 'commit', words: words('tiene dudas?', 4) }])
  assert.deepEqual(out[1], { text: '¿Alguien tiene dudas?', start: 3 })
})

test('a clear pause or closing the microphone also ends it, a hesitation does not', () => {
  const { out, sentences } = collect()
  sentences.add([{ type: 'commit', words: words('vamos a') }, { type: 'eou', p: 0.3 }, { type: 'partial' }])
  assert.equal(out.length, 0)
  sentences.add([{ type: 'eou', p: 0.9 }])
  sentences.add([{ type: 'commit', words: words('y luego') }])
  sentences.flush()
  sentences.flush()
  assert.deepEqual(out.map((s) => s.text), ['vamos a', 'y luego'])
})

test('the sentence being said can be read before it ends', () => {
  const { sentences } = collect()
  sentences.add([{ type: 'commit', words: words('vamos a') }])
  assert.equal(sentences.current(), 'vamos a')
  sentences.flush()
  assert.equal(sentences.current(), '')
})

test('speech without stops is cut before it grows too long', () => {
  const { out, sentences } = collect()
  sentences.add([{ type: 'commit', words: words('palabra '.repeat(100).trim()) }])
  assert.ok(out.length >= 2)
  assert.ok(out.every((s) => s.text.length < 320))
})
