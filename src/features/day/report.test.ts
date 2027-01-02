import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { HelpRequest, Task } from '../../../shared/schema.ts'
import { didToday, isReportTime } from './report.ts'

const now = +new Date(2027, 0, 4, 18), yesterday = now - 86_400_000
const task = (text: string, done: number | null): Task => ({ id: text, userId: 'a', text, due: null, created: 0, done, by: null, byName: null })
const ask = (r: Partial<HelpRequest>): HelpRequest => ({ id: '1', kind: 'review', from: 'b', fromName: 'Beto', to: 'a', toName: 'Ana', text: 'El\nmenú', link: null, status: 'done', created: now, updated: now, later: null, called: null, replies: [], ...r })

test('el reporte se arma con lo de hoy', () => {
  assert.deepEqual(didToday([task('Demo', now), task('Ayer', yesterday), task('Falta', null)], [
    ask({}), ask({ status: 'waiting' }), ask({ updated: yesterday }), ask({ from: 'a', to: 'b', text: 'El chat', status: 'waiting' }),
  ], 'a', now), ['Demo', 'Revisar (Beto): El menú', 'Enviar a revisión: El chat'])
})
test('se pide al final de un día de trabajo', () => {
  assert.equal(isReportTime(new Date(2027, 0, 4, 17, 29)), false)
  assert.equal(isReportTime(new Date(2027, 0, 4, 17, 30)), true)
  assert.equal(isReportTime(new Date(2027, 0, 3, 20)), false) // Sunday.
})
