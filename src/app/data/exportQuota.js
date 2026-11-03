// Server-side export quota client (api/export-quota.js).
//  GET  -> { tier, month, hand:{used,limit|null}, session:{used,limit|null} }
//  POST { kind } -> consumes one; 429 { error: 'quota_exceeded' } at the limit.
import { auth } from '../../lib/firebase'

async function call(method, body) {
  const user = auth.currentUser
  if (!user) throw new Error('not-signed-in')
  const token = await user.getIdToken()
  const res = await fetch('/api/export-quota', {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  return { status: res.status, ok: res.ok, data }
}

export async function getQuota() {
  const r = await call('GET')
  if (!r.ok) throw new Error(`quota-${r.status}`)
  return r.data
}

// -> { allowed: true, quota } | { allowed: false, reason: 'quota_exceeded' | 'unavailable' }
// count: number of single hands for kind 'hand' (1..100); a session is count 1.
// Export only after allowed:true. Network errors, 401 and 500 are 'unavailable' (try again).
export async function consumeQuota(kind, count = 1) {
  try {
    const r = await call('POST', { kind, count })
    if (r.status === 429) return { allowed: false, reason: 'quota_exceeded' }
    if (r.status === 403) return { allowed: false, reason: 'subscription_required' }
    if (!r.ok) return { allowed: false, reason: 'unavailable' }
    return { allowed: true, quota: r.data }
  } catch {
    return { allowed: false, reason: 'unavailable' }
  }
}

// Remaining count for a limited kind; null when unlimited.
export const remaining = (q) => (q && q.limit != null ? Math.max(0, q.limit - q.used) : null)
