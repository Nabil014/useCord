// The engine hands over words one by one; the transcript is written in sentences.
export interface Word { text: string; start: number; end: number; join?: boolean }
export type EngineEvent = { type: 'commit'; words: Word[] } | { type: 'eou'; p: number } | { type: 'partial' | 'replace' }

export interface Sentence { text: string; start: number }

const ENDS = /[.?!…]["»)]?$/
const LONG = 300

export function createSentences(write: (sentence: Sentence) => void) {
  let words: Word[] = []
  /** The sentence being said, so far. */
  const current = () => words.map((w, i) => (i && !w.join ? ' ' : '') + w.text).join('').replace(/\s+/g, ' ').trim()
  const flush = () => {
    const text = current()
    const start = words[0]?.start ?? 0
    words = []
    if (text) write({ text, start })
  }
  return {
    add(events: EngineEvent[]) {
      for (const event of events) {
        if (event.type === 'commit') {
          for (const word of event.words) {
            words.push(word)
            if (ENDS.test(word.text) || words.reduce((n, w) => n + w.text.length + 1, 0) > LONG) flush()
          }
        } else if (event.type === 'eou' && event.p > 0.5) flush() // A pause that ends the sentence.
      }
    },
    flush,
    current,
  }
}
