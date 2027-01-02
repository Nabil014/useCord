// Whose task it is, from how it is written: «Beto: revisar el contrato», «Ana enviará la propuesta».
const plain = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/** The only one of these people who is named in the text, by their name or the first word of it. With none or several, nobody. */
export function ownerOf(text: string, people: { id: string; name: string }[]) {
  const words = ` ${plain(text).replace(/[^\p{L}\p{N}]+/gu, ' ')} `
  const named = (name: string) => words.includes(` ${plain(name).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `)
  const full = people.filter((p) => named(p.name))
  const found = full.length ? full : people.filter((p) => named(p.name.split(/\s+/)[0]!))
  return found.length === 1 ? found[0]!.id : null
}
