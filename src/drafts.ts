// What you wrote and haven't sent, one per conversation, kept in this browser until you sign out.

const PREFIX = 'draft:'
const keyOf = (user: string, channel: string) => `${PREFIX}${user}:${channel}`
/** The chats on screen, so that a failed message goes back into the box you are looking at. */
const open = new Map<string, (failed: string) => void>()
let signOuts = 0

export const joined = (first: string, then: string) => [first, then].filter(Boolean).join('\n')

// A browser may refuse to store (full, or blocked): the chat has to work all the same.
export function readDraft(user: string, channel: string) {
  try { return localStorage.getItem(keyOf(user, channel)) ?? '' } catch { return '' }
}

export function saveDraft(user: string, channel: string, text: string) {
  try {
    if (text) localStorage.setItem(keyOf(user, channel), text)
    else localStorage.removeItem(keyOf(user, channel))
  } catch { /* It stays in the box, as long as the chat is open. */ }
}

export function onReturn(user: string, channel: string, back: (failed: string) => void) {
  const key = keyOf(user, channel)
  open.set(key, back)
  return () => { if (open.get(key) === back) open.delete(key) }
}

/**
 * Call it before sending. The function it returns gives the text back if sending fails,
 * also when you have left that chat meanwhile. After signing out there is nowhere to give it back to.
 */
export function sending(user: string, channel: string, text: string) {
  const session = signOuts
  return () => {
    if (session !== signOuts) return
    const back = open.get(keyOf(user, channel))
    if (back) back(text)
    else saveDraft(user, channel, joined(text, readDraft(user, channel)))
  }
}

export function clearDrafts() {
  signOuts++
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key)
  } catch { /* Nothing could have been stored either. */ }
}
