/** How long a meeting was. */
export function lasted(ms: number) {
  const minutes = Math.max(1, Math.round(ms / 60_000)), hours = Math.floor(minutes / 60), rest = minutes % 60
  return hours ? `${hours} h${rest ? ` ${rest} min` : ''}` : `${minutes} min`
}
