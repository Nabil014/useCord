/** Where the cursor goes when the text around it changes. */
export function moveCaret(before: string, after: string, caret: number) {
  let same = 0
  while (same < caret && before[same] === after[same]) same++
  return same === caret ? caret : Math.max(same, caret + after.length - before.length)
}
