// Dates and times as the app writes them.
export const time = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' })
export const hour = new Intl.DateTimeFormat('es', { timeStyle: 'short' })
/** A day as `2027-01-31`, on this computer's clock. */
export const dayOf = (at: number) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
/** How long ago, in words. */
export function ago(at: number, now = Date.now()) {
  const minutes = Math.floor((now - at) / 60_000), hours = Math.floor(minutes / 60), days = Math.floor(hours / 24)
  return minutes < 1 ? 'ahora' : minutes < 60 ? `hace ${minutes} min` : hours < 24 ? `hace ${hours} h` : days === 1 ? 'ayer' : `hace ${days} días`
}
