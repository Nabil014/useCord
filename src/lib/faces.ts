// The drawn face of whoever has no photo.
/** 0 short, 1 long, 2 bun, 3 beard. */
export type Cut = 0 | 1 | 2 | 3
export interface Look { skin: string; hair: string; clothes: string; cut: Cut }

const SKINS = ['#f0c6a6', '#e6b18d', '#d39a74', '#c98f69', '#a86f4b', '#8f5c3e']
const HAIRS = ['#171212', '#3a2119', '#6d4628', '#9a4a22', '#c98b3c', '#8b8f96']
const CLOTHES = ['#24424f', '#2f5d8c', '#1f6f5c', '#8a3350', '#5a4a91', '#9a4b22', '#3c4450']

const hashOf = (text: string) => {
  let hash = 2166136261
  for (const c of text) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619) >>> 0
  return hash
}

/** Always the same one for the same text. A beard is only for whoever picks it. */
export function lookOf(text: string, beards = false): Look {
  const pick = <T,>(what: string, list: readonly T[]) => list[hashOf(what + text) % list.length]!
  return { skin: pick('skin', SKINS), hair: pick('hair', HAIRS), clothes: pick('clothes', CLOTHES), cut: pick<Cut>('cut', beards ? [0, 1, 2, 3] : [0, 1, 2]) }
}
