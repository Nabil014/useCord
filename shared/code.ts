// `Inline code` and ```blocks``` inside a message. Shared: the server must not count mentions written in code.
export type Piece = { kind: 'text' | 'inline' | 'block'; text: string; lang?: string }

/** A first line with a single word after the fence names the language. */
const CODE = /```(?:([\p{L}\p{N}_+#.-]{1,20})?\r?\n)?([\s\S]*?)```|`([^`\n]+)`/gu

export function pieces(message: string): Piece[] {
  const out: Piece[] = []
  let at = 0, afterBlock = false
  const plain = (end: number, beforeBlock: boolean) => {
    let text = message.slice(at, end)
    // A block already sits on its own line.
    if (afterBlock) text = text.replace(/^\r?\n/, '')
    if (beforeBlock) text = text.replace(/\r?\n$/, '')
    if (text) out.push({ kind: 'text', text })
  }
  for (const m of message.matchAll(CODE)) {
    const [whole, lang, body, inline] = m
    const block = inline === undefined
    const text = block ? body!.replace(/\r?\n$/, '') : inline
    if (!text.trim()) continue
    plain(m.index, block)
    out.push(block ? { kind: 'block', text, ...(lang && { lang }) } : { kind: 'inline', text })
    at = m.index + whole.length
    afterBlock = block
  }
  plain(message.length, false)
  return out
}

/** Whether a block was opened and not closed yet, so Enter writes a new line instead of sending. */
export const openBlock = (before: string) => before.split('```').length % 2 === 0
