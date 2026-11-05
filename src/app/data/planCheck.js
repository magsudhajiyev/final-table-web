// Real paid-plan check for the dashboard gate. The stored users/{uid}
// subscriptionTier can be empty (webhook mirror), so when the local
// resolveAccess says "not allowed" we ask the syncSubscription Cloud Function,
// which re-reads the subscriber from RevenueCat.
//   POST -> 200 { tier, expiresAtMs, inTrial } | 502 { error: 'rc_unavailable' }
import { normalizeTier, PAID_TIERS } from '../access.js'

export const SYNC_URL = 'https://us-central1-poker-tracker-52df8.cloudfunctions.net/syncSubscription'
export const SYNC_TIMEOUT_MS = 6000

// -> { ok: true, tier, expiresAtMs, inTrial } | { ok: false, reason: 'timeout' | 'unavailable' | 'network' }
// A paid tier whose expiresAtMs is in the past is reported as 'free'.
export async function fetchSyncedTier(getToken, { fetchImpl = fetch, timeoutMs = SYNC_TIMEOUT_MS, now = Date.now() } = {}) {
  const ctl = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; ctl.abort() }, timeoutMs)
  try {
    const token = await getToken()
    const res = await fetchImpl(SYNC_URL, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, signal: ctl.signal })
    if (!res.ok) return { ok: false, reason: 'unavailable' }
    const data = await res.json().catch(() => null)
    if (!data) return { ok: false, reason: 'unavailable' }
    const exp = typeof data.expiresAtMs === 'number' ? data.expiresAtMs : null
    const tier = normalizeTier(data.tier)
    const live = exp == null || exp > now
    return { ok: true, tier: live ? tier : 'free', expiresAtMs: exp, inTrial: data.inTrial === true }
  } catch {
    return { ok: false, reason: timedOut ? 'timeout' : 'network' }
  } finally {
    clearTimeout(timer)
  }
}

// Merges the local (Firestore/grant/admin) result with the synced one.
// -> { allowed, tier, source, checkFailed }
export function mergeAccess(local, synced) {
  if (local.allowed) return { ...local, checkFailed: false }
  if (synced && synced.ok && PAID_TIERS.includes(synced.tier)) {
    return { allowed: true, tier: synced.tier, source: 'subscription', checkFailed: false }
  }
  return { ...local, checkFailed: !synced || !synced.ok }
}

// Result label for web_plans_recheck.
export function recheckResult(merged) {
  if (merged.allowed) return 'subscribed'
  return merged.checkFailed ? 'failed' : 'still_free'
}
