// Firestore values arrive as Timestamp, ISO string, epoch number or Date.
export function toDate(v) {
  if (v == null) return null
  if (v instanceof Date) return isNaN(v) ? null : v
  if (typeof v.toDate === 'function') return v.toDate()
  if (typeof v === 'number') return new Date(v)
  if (typeof v === 'string') {
    const d = new Date(v)
    return isNaN(d) ? null : d
  }
  if (typeof v.seconds === 'number') return new Date(v.seconds * 1000)
  return null
}
