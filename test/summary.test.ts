// What the model is given to summarize, and how the parts of a long call are joined.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { merge, pieces } from '../src/transcription/summaryText.ts'

const file = `Transcripción de la llamada
Participan: Ana, Beto

Momentos marcados
★ [00:01] Ana: Publicamos el lunes. (lo marcó Beto)

Todo lo que se dijo
★ [00:01] Ana: Publicamos el lunes.
[00:05] Beto: De acuerdo.
`

test('only what was said is read, once, keeping the marks', () => {
  assert.deepEqual(pieces(file), ['★ Ana: Publicamos el lunes.\nBeto: De acuerdo.'])
  assert.deepEqual(pieces('[00:01] Ana: Hola.'), ['Ana: Hola.'])
  assert.deepEqual(pieces('Transcripción de la llamada'), [])
})

test('a long call is split without cutting sentences', () => {
  assert.deepEqual(pieces(file, 30), ['★ Ana: Publicamos el lunes.', 'Beto: De acuerdo.'])
})

test('the summaries of the parts are joined without repeating', () => {
  const part = { resumen: 'Uno.', decisiones: ['Lunes'], tareas: [], pendientes: ['Logo'] }
  assert.deepEqual(merge([part, { ...part, resumen: 'Dos.', tareas: ['Ana avisa', ' '] }]),
    { resumen: 'Uno. Dos.', decisiones: ['Lunes'], tareas: ['Ana avisa'], pendientes: ['Logo'] })
})
