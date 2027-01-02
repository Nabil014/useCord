// Formatting without typing the marks: what the buttons, the shortcuts and Shift+Enter change in a text box.
import type { KeyboardEvent } from 'react'
import { openBlock } from '../../../shared/code.ts'

export type Format = 'bold' | 'italic' | 'strike' | 'code' | 'bullet' | 'number' | 'quote'
/** Replace `from`–`to` with `insert`, and leave `start`–`end` selected. */
export interface Change { from: number; to: number; insert: string; start: number; end: number }

// Italics with «_», so that it is never confused with the two asterisks of bold.
const MARKS = { bold: '**', italic: '_', strike: '~~', code: '`' } as const
/** The start of a list item or a quote. */
const PREFIX = /^(?: {0,3}(?:[-*] |\d{1,9}[.)] )|> )/
const LINES = { bullet: /^ {0,3}[-*] /, number: /^ {0,3}\d{1,9}[.)] /, quote: /^> / }

const lineStart = (text: string, at: number) => text.lastIndexOf('\n', at - 1) + 1
const lineEnd = (text: string, at: number) => { const i = text.indexOf('\n', at); return i < 0 ? text.length : i }

/** Puts the format on the selection, or takes it off if it already has it. */
export function toggle(text: string, start: number, end: number, format: Format): Change {
  if (format === 'bullet' || format === 'number' || format === 'quote') return lines(text, start, end, format)
  if (format === 'code' && text.slice(start, end).includes('\n')) return block(text, start, end)
  const mark = MARKS[format], size = mark.length
  if (start === end) {
    // Between an empty pair: take it away. Otherwise open one and write inside.
    if (text.slice(start - size, start) === mark && text.slice(start, start + size) === mark) return { from: start - size, to: start + size, insert: '', start: start - size, end: start - size }
    return { from: start, to: start, insert: mark + mark, start: start + size, end: start + size }
  }
  // The marks hug the words: spaces and line breaks at the ends stay outside.
  const picked = text.slice(start, end)
  if (!picked.trim()) return { from: start, to: end, insert: picked, start, end }
  start += picked.length - picked.trimStart().length
  end -= picked.length - picked.trimEnd().length
  const inner = text.slice(start, end)
  if (text.slice(start - size, start) === mark && text.slice(end, end + size) === mark) return { from: start - size, to: end + size, insert: inner, start: start - size, end: end - size }
  // Format doesn't cross lines, so each one gets its own pair, after its list or quote mark.
  const parts = inner.split('\n').map((line) => {
    const [, head = '', body = '', tail = ''] = /^((?:[-*] |\d{1,9}[.)] |> |\s)*)(.*?)(\s*)$/.exec(line)!
    return { head, body, tail, has: body.length > size * 2 && body.startsWith(mark) && body.endsWith(mark) }
  })
  const off = parts.every((p) => !p.body || p.has)
  const insert = parts.map((p) => p.head + (!p.body ? '' : off ? p.body.slice(size, -size) : p.has ? p.body : mark + p.body + mark) + p.tail).join('\n')
  // On a single new pair the words stay selected, without the marks.
  const inside = !off && parts.length === 1 && !parts[0]!.head
  return { from: start, to: end, insert, start: inside ? start + size : start, end: inside ? end + size : start + insert.length }
}

/** Several lines of code go in a block of their own. */
function block(text: string, start: number, end: number): Change {
  const before = start && text[start - 1] !== '\n' ? '\n' : '', after = end < text.length && text[end] !== '\n' ? '\n' : ''
  const body = text.slice(start, end).replace(/\n$/, '')
  const insert = `${before}\`\`\`\n${body}\n\`\`\`${after}`
  const at = start + before.length + 4
  return { from: start, to: end, insert, start: at, end: at + body.length }
}

function lines(text: string, start: number, end: number, format: keyof typeof LINES): Change {
  const from = lineStart(text, start)
  // A selection that ends right after a line break doesn't take the next line.
  const to = lineEnd(text, end > start && text[end - 1] === '\n' ? end - 1 : end)
  const old = text.slice(from, to).split('\n')
  const filled = old.filter((line) => line.trim())
  const off = !!filled.length && filled.every((line) => LINES[format].test(line))
  let n = 0
  const insert = old.map((line) => {
    if (off) return line.replace(LINES[format], '')
    if (!line.trim() && old.length > 1) return line
    // A list takes the place of the other kind of list; a quote goes around whatever there is.
    if (format === 'quote') return '> ' + line.replace(LINES.quote, '')
    const [, quote = '', rest = ''] = /^(> )?(.*)$/.exec(line)!
    return quote + (format === 'bullet' ? '- ' : `${++n}. `) + rest.replace(PREFIX, '')
  }).join('\n')
  const single = start === end
  const caret = Math.max(from, start + insert.length - (to - from))
  return { from, to, insert, start: single ? caret : from, end: single ? caret : from + insert.length }
}

/** What Shift+Enter does inside a list or a quote: the next item, or out of it from an empty one. */
export function newLine(text: string, at: number): Change | null {
  const from = lineStart(text, at), line = text.slice(from, lineEnd(text, at))
  const found = PREFIX.exec(line)
  if (!found || at - from < found[0].length || openBlock(text.slice(0, at))) return null
  const prefix = found[0]
  if (!line.slice(prefix.length).trim()) return { from, to: from + line.length, insert: '', start: from, end: from }
  const next = prefix.replace(/\d+/, (n) => String(Number(n) + 1))
  return { from: at, to: at, insert: '\n' + next, start: at + 1 + next.length, end: at + 1 + next.length }
}

/** Writes it as if typed, so that Ctrl+Z undoes it and the app hears about it. */
export function write(box: HTMLTextAreaElement, change: Change) {
  box.focus()
  box.setSelectionRange(change.from, change.to)
  if (change.insert !== box.value.slice(change.from, change.to)) {
    if (change.insert) document.execCommand('insertText', false, change.insert)
    else document.execCommand('delete')
  }
  box.setSelectionRange(change.start, change.end)
}

const MAC = () => /Mac|iPhone|iPad/.test(navigator.platform)
/** How the key that goes with the shortcuts is written. */
export const MOD = typeof navigator !== 'undefined' && MAC() ? '⌘' : 'Ctrl+'

/**
 * The shortcuts and line breaks of a box where messages are written. True if the key was dealt with.
 * With `writing`, Enter breaks the line like Shift+Enter does.
 */
export function formatKey(e: KeyboardEvent<HTMLTextAreaElement>, writing = false) {
  const box = e.currentTarget, { selectionStart: start, selectionEnd: end, value } = box
  let change: Change | null = null
  const mod = MAC() ? e.metaKey : e.ctrlKey
  if (e.key === 'Enter' && !mod && (e.shiftKey || writing) && !e.nativeEvent.isComposing && start === end) change = newLine(value, start)
  else if (mod && !e.altKey) {
    const key = e.key.toLowerCase()
    const format = !e.shiftKey ? ({ b: 'bold', i: 'italic', e: 'code' } as const)[key as 'b'] : key === 'x' ? 'strike' : undefined
    if (format) change = toggle(value, start, end, format)
  }
  if (!change) return false
  e.preventDefault()
  write(box, change)
  return true
}
