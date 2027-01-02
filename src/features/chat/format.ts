// The little Markdown of a message: bold, italics, strikethrough, lists and quotes. It returns plain data,
// so nothing anybody writes is ever read as HTML.
import { pieces } from '../../../shared/code.ts'

export type Inline = string
  | { kind: 'code' | 'link' | 'mention'; text: string }
  | { kind: 'bold' | 'italic' | 'strike'; children: Inline[] }
export type Block =
  | { kind: 'text'; children: Inline[] }
  | { kind: 'quote'; children: Block[] }
  | { kind: 'list'; start: number | null; items: Inline[][] }
  | { kind: 'code'; text: string; lang?: string | undefined }

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Code, links and mentions are set aside as they are, marked so: their `_` and `*` aren't formatting. */
const KEPT = /\uE000(\d+)\uE001/

// Markers hug what they format. The lengths are bounded so that a long message full of loose ones stays quick.
const STYLES = [
  ['bold', /(?<!\\)\*\*(?=\S)([^\n]{0,1000}?[^\s\\])\*\*(?!\*)/u],
  ['strike', /(?<!\\)~~(?=\S)([^\n]{0,1000}?[^\s\\])~~/u],
  // Not inside a word, so that 2*3*4 and nombre_de_archivo stay as written.
  ['italic', /(?<![\p{L}\p{N}\\*])\*(?=[^\s*])([^*\n]{0,1000}?[^\s*\\])\*(?![\p{L}\p{N}*])/u],
  ['italic', /(?<![\p{L}\p{N}\\_])_(?=[^\s_])([^\n]{0,1000}?[^\s\\])_(?![\p{L}\p{N}_])/u],
] as const

function inline(line: string, kept: Inline[]): Inline[] {
  let first: { kind: 'bold' | 'italic' | 'strike'; match: RegExpExecArray } | undefined
  for (const [kind, pattern] of STYLES) {
    const match = pattern.exec(line)
    if (match && (!first || match.index < first.match.index)) first = { kind, match }
  }
  if (!first) return line.split(KEPT).map((part, i) => (i % 2 ? kept[Number(part)]! : part)).filter((part) => part !== '')
  const { kind, match } = first
  return [
    ...inline(line.slice(0, match.index), kept),
    { kind, children: inline(match[1]!, kept) },
    ...inline(line.slice(match.index + match[0].length), kept),
  ]
}

const QUOTE = /^> (?=\S)|^>$/, BULLET = /^ {0,3}[-*] +(?=\S)/, NUMBER = /^ {0,3}(\d{1,9})[.)] +(?=\S)/

function blocks(lines: string[], kept: Inline[], quoted = false): Block[] {
  const out: Block[] = []
  let at = 0
  /** The lines from here on that start with the mark, without it. */
  const run = (mark: RegExp) => {
    const found: string[] = []
    while (at < lines.length && mark.test(lines[at]!)) found.push(lines[at++]!.replace(mark, ''))
    return found
  }
  let text: Inline[] = [], written = 0
  const flush = () => {
    if (text.length) out.push({ kind: 'text', children: text })
    text = []
    written = 0
  }
  while (at < lines.length) {
    const line = lines[at]!, number = NUMBER.exec(line)
    if (!quoted && QUOTE.test(line)) {
      flush()
      out.push({ kind: 'quote', children: blocks(run(QUOTE), kept, true) })
    } else if (BULLET.test(line)) {
      flush()
      out.push({ kind: 'list', start: null, items: run(BULLET).map((item) => inline(item, kept)) })
    } else if (number) {
      flush()
      out.push({ kind: 'list', start: Number(number[1]), items: run(NUMBER).map((item) => inline(item, kept)) })
    } else {
      if (written++) text.push('\n')
      text.push(...inline(line, kept))
      at++
    }
  }
  flush()
  return out
}

/** A message as it is drawn. `mentioned` are the names the message really mentions. */
export function format(message: string, mentioned: string[] = []): Block[] {
  const names = mentioned.length ? [...mentioned, 'todos'].sort((a, b) => b.length - a.length).map(escape).join('|') : null
  const marks = new RegExp(`(https?://[^\\s<\\uE000]+${names ? `|@(?:${names})(?![\\p{L}\\p{N}_])` : ''})`, 'iu')
  const out: Block[] = []
  let kept: Inline[] = [], text = ''
  const keep = (part: Inline) => `\uE000${kept.push(part) - 1}\uE001`
  const flush = () => {
    if (text) out.push(...blocks(text.split(/\r?\n/), kept))
    kept = []
    text = ''
  }
  for (const piece of pieces(message.replace(/[\uE000\uE001]/g, ''))) {
    if (piece.kind === 'block') {
      flush()
      out.push({ kind: 'code', text: piece.text, lang: piece.lang })
    } else if (piece.kind === 'inline') {
      text += keep({ kind: 'code', text: piece.text })
    } else {
      piece.text.split(marks).forEach((part, i) => {
        if (!(i % 2)) return void (text += part)
        if (part.startsWith('@')) return void (text += keep({ kind: 'mention', text: part }))
        // In «**https://…**» the closing marks aren't part of the address.
        const closing = /(\*{1,3}|~~|_)$/.exec(part)?.[0]
        const url = closing && text.slice(text.lastIndexOf('\n') + 1).includes(closing) ? part.slice(0, -closing.length) : part
        text += keep({ kind: 'link', text: url }) + part.slice(url.length)
      })
    }
  }
  flush()
  return out
}
