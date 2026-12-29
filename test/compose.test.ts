import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newLine, toggle, type Change, type Format } from '../src/compose.ts'

/** «a[b]c» is a text with «b» selected; «|» is the cursor. */
const read = (marked: string) => {
  const start = marked.search(/[[|]/), one = marked.includes('|')
  const text = marked.replace(/[[\]|]/g, '')
  return { text, start, end: one ? start : marked.indexOf(']') - 1 }
}
const show = (text: string, c: Change) => {
  const out = text.slice(0, c.from) + c.insert + text.slice(c.to)
  return c.start === c.end ? out.slice(0, c.start) + '|' + out.slice(c.start) : `${out.slice(0, c.start)}[${out.slice(c.start, c.end)}]${out.slice(c.end)}`
}
const press = (marked: string, format: Format) => { const { text, start, end } = read(marked); return show(text, toggle(text, start, end, format)) }
const enter = (marked: string) => { const { text, start } = read(marked); const c = newLine(text, start); return c && show(text, c) }

test('wraps the selection, and pressing again takes it off', () => {
  assert.equal(press('a [bien] c', 'bold'), 'a **[bien]** c')
  assert.equal(press('a **[bien]** c', 'bold'), 'a [bien] c')
  assert.equal(press('a [**bien**] c', 'bold'), 'a [bien] c')
  assert.equal(press('[hola ]mundo', 'strike'), '~~[hola]~~ mundo')
  assert.equal(press('**[x]**', 'italic'), '**_[x]_**')
})

test('with nothing selected it opens a pair to write inside', () => {
  assert.equal(press('di |', 'bold'), 'di **|**')
  assert.equal(press('di **|**', 'bold'), 'di |')
})

test('each line gets its own marks, keeping the list', () => {
  assert.equal(press('[- uno\n- dos]', 'bold'), '[- **uno**\n- **dos**]')
  assert.equal(press('[- **uno**\n- **dos**]', 'bold'), '[- uno\n- dos]')
})

test('several lines of code go in a block', () => {
  assert.equal(press('mira: [a = 1\nb = 2]', 'code'), 'mira: \n```\n[a = 1\nb = 2]\n```')
})

test('lists and quotes mark whole lines', () => {
  assert.equal(press('[uno\ndos]', 'bullet'), '[- uno\n- dos]')
  assert.equal(press('[- uno\n- dos]', 'number'), '[1. uno\n2. dos]')
  assert.equal(press('[1. uno\n2. dos]', 'number'), '[uno\ndos]')
  assert.equal(press('ho|la', 'quote'), '> ho|la')
  assert.equal(press('|', 'bullet'), '- |')
})

test('Shift+Enter goes on with the list, or leaves it from an empty item', () => {
  assert.equal(enter('- uno|'), '- uno\n- |')
  assert.equal(enter('9. nueve|'), '9. nueve\n10. |')
  assert.equal(enter('> cita|'), '> cita\n> |')
  assert.equal(enter('- uno\n- |'), '- uno\n|')
  assert.equal(enter('sin lista|'), null)
  assert.equal(enter('|- uno'), null)
  assert.equal(enter('```\n- uno|'), null)
})
