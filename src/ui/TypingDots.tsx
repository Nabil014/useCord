/** Someone is writing in a conversation you don't have open. `who` is what is read out and shown on hover. */
export function TypingDots({ who }: { who: string | undefined }) {
  return who ? <span className="dots" role="img" aria-label={who} title={who}><i /><i /><i /></span> : null
}
