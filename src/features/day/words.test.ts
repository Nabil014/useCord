import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { HelpRequest } from '../../../shared/schema.ts'
import { dueText, linkName, newsOf } from './words.ts'

const r: HelpRequest = { id: '1', kind: 'review', from: 'a', fromName: 'Ana', to: 'b', toName: 'Beto', text: '', link: null, status: 'waiting', created: 0, updated: 0, later: null, called: null, replies: [] }

test('solo avisa a quien le toca', () => {
  assert.equal(newsOf(r, 'b'), 'Ana te pide una revisión')
  assert.equal(newsOf(r, 'a'), '')
  assert.equal(newsOf({ ...r, status: 'changes' }, 'a'), 'Beto pide cambios')
  assert.equal(newsOf({ ...r, status: 'changes' }, 'b'), '')
})
test('el nombre del enlace', () => {
  assert.equal(linkName('https://github.com/x/y/pull/12/files'), 'PR #12')
  assert.equal(linkName('https://www.figma.com/file/1'), 'figma.com')
})
test('cuándo vence, también al cambiar de año', () => {
  const now = +new Date(2026, 11, 31, 23, 30)
  assert.deepEqual(dueText('2026-12-31', now), { text: 'Hoy', late: false })
  assert.deepEqual(dueText('2027-01-01', now), { text: 'Mañana', late: false })
  assert.equal(dueText('2026-12-30', now).late, true)
  assert.equal(dueText('2027-01-02', now).late, false)
})
