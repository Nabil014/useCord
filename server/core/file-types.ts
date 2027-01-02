// What a file is, from its bytes.

/** The only kinds shown in the browser. */
export const INLINE = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'video/mp4', 'video/webm'])

/** What the file really is, not what the browser says. */
export function imageType(data: Buffer) {
  if (data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png'
  if (data.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return 'image/jpeg'
  if (data.subarray(0, 4).toString() === 'RIFF' && data.subarray(8, 12).toString() === 'WEBP') return 'image/webp'
  return null
}
export function isAudio(data: Buffer) {
  const start = data.subarray(0, 4).toString('latin1')
  return start.startsWith('ID3') || start === 'OggS' || (start === 'RIFF' && data.subarray(8, 12).toString('latin1') === 'WAVE')
    || (data[0] === 0xff && (data[1]! & 0xe0) === 0xe0) // An MP3 without a header.
}
export const isGif = (data: Buffer) => ['GIF87a', 'GIF89a'].includes(data.subarray(0, 6).toString('latin1'))
