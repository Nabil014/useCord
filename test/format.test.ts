import assert from 'node:assert/strict'
import { test } from 'node:test'
import { format, type Block, type Inline } from '../src/format.ts'

/** A short way of writing what comes out. */
const show = (parts: Inline[]): string => parts.map((p) => typeof p === 'string' ? p
  : 'children' in p ? `${p.kind}(${show(p.children)})` : `${p.kind}[${p.text}]`).join('')
const drawn = (blocks: Block[]): string[] => blocks.map((b) => b.kind === 'text' ? show(b.children)
  : b.kind === 'code' ? `code{${b.text}}` : b.kind === 'quote' ? `quote{${drawn(b.children).join('|')}}`
    : `${b.start === null ? 'ul' : 'ol' + b.start}{${b.items.map(show).join('|')}}`)
const one = (text: string, mentioned?: string[]) => drawn(format(text, mentioned)).join(' · ')

test('bold, italics and strikethrough, also one inside another', () => {
  assert.equal(one('**negrita**, *cursiva*, _otra_ y ~~tachado~~'), 'bold(negrita), italic(cursiva), italic(otra) y strike(tachado)')
  assert.equal(one('***las dos***'), 'bold(italic(las dos))')
  assert.equal(one('**usa `npm ci` ya**'), 'bold(usa code[npm ci] ya)')
})

test('what only looks like formatting stays as written', () => {
  for (const text of ['2*3*4', 'mi_archivo_final.ts', 'a * b * c', '** suelto **', '*sin cerrar', '¯\\_(ツ)_/¯', 'ojo >:(', '-5 grados']) {
    assert.equal(one(text), text)
  }
})

test('nothing applies inside code', () => {
  assert.equal(one('`**no**`'), 'code[**no**]')
  assert.equal(one('```\n- no\n**no**\n```'), 'code{- no\n**no**}')
})

test('links keep their underscores and asterisks, and can be formatted around', () => {
  assert.equal(one('https://a.com/x_y_z y https://a.com/*todo*'), 'link[https://a.com/x_y_z] y link[https://a.com/*todo*]')
  assert.equal(one('https://a.com/_privado_'), 'link[https://a.com/_privado_]')
  assert.equal(one('**https://a.com**'), 'bold(link[https://a.com])')
})

test('mentions still work, also formatted', () => {
  assert.equal(one('**@Ana** y @todos', ['Ana']), 'bold(mention[@Ana]) y mention[@todos]')
  assert.equal(one('@a_b_ y @nadie', ['a_b_']), 'mention[@a_b_] y @nadie')
})

test('lists and quotes are made of the lines that start with their mark', () => {
  assert.deepEqual(drawn(format('Hoy:\n- **uno**\n* dos\nfin')), ['Hoy:', 'ul{bold(uno)|dos}', 'fin'])
  assert.deepEqual(drawn(format('3. tres\n4) cuatro')), ['ol3{tres|cuatro}'])
  assert.deepEqual(drawn(format('> cita\n> - con lista\n>\n> y más\nrespuesta')), ['quote{cita|ul{con lista}|\ny más}', 'respuesta'])
  assert.deepEqual(drawn(format('línea\n\notra')), ['línea\n\notra'])
})

test('HTML is only text, and a long message full of loose marks stays quick', () => {
  assert.equal(one('<img src=x onerror=alert(1)>'), '<img src=x onerror=alert(1)>')
  const started = Date.now()
  format('** a '.repeat(4000))
  format('_a '.repeat(6600))
  assert.ok(Date.now() - started < 1500)
})
