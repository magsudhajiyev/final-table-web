import './_admin.js'
import { getFirestore } from 'firebase-admin/firestore'
import { resolveAccess } from '../src/app/access.js'

export const PRO_EXPORT_LIMIT = 30
export const EXPORT_KINDS = ['hand', 'session']

// Pure: decoded ID token + Firestore docs -> 'free' | 'pro' | 'elite' | 'club'.
// Delegates to src/app/access.js so server and dashboard never disagree.
export function tierFromDocs({ decoded, userDoc, grant, now = new Date() }) {
  const user = { email: decoded?.email, emailVerified: decoded?.email_verified === true }
  return resolveAccess({ user, userDoc, grant, now }).tier
}

export async function resolveTier(decoded, now = new Date()) {
  const db = getFirestore()
  const [u, g] = await Promise.all([
    db.collection('users').doc(decoded.uid).get(),
    db.collection('partner_grants').doc(decoded.uid).get(),
  ])
  return tierFromDocs({
    decoded,
    userDoc: u.exists ? u.data() : null,
    grant: g.exists ? g.data() : null,
    now,
  })
}

// UTC calendar month key, e.g. '2026-11'. (The app uses the local month.)
export function monthKey(now = new Date()) {
  return now.toISOString().slice(0, 7)
}

// null = unlimited.
export function exportLimit(tier) {
  return tier === 'pro' ? PRO_EXPORT_LIMIT : null
}

// Pure: stored doc (may be missing / stale month) -> counters for `month`.
export function currentUsage(stored, month) {
  if (!stored || stored.month !== month) return { hand: 0, session: 0 }
  return { hand: Number(stored.hand) || 0, session: Number(stored.session) || 0 }
}

// Pure: -> { ok, usage } ; ok=false when consuming `count` would pass `limit`.
export function consume(usage, kind, count, limit) {
  if (limit != null && usage[kind] + count > limit) return { ok: false, usage }
  return { ok: true, usage: { ...usage, [kind]: usage[kind] + count } }
}
