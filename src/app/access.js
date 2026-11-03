// Access + tier rules for the player web dashboard. Pure functions, no IO.
// Mirrors the mobile app: SubscriptionService (tier), PartnerGrantService
// (grants), FreeTierLimits.sessionHistoryCutoff (history window) and
// FeatureFlagService (flag modes).
import { toDate } from './time.js'

// Same address as SUPER_ADMIN_EMAIL in src/lib/firebase.js (kept separate so
// this module stays importable without initialising Firebase, e.g. in tests).
export const SUPER_ADMIN_EMAIL = 'magsud94@gmail.com'
export const PAID_TIERS = ['pro', 'elite', 'club']
const RANK = { free: 0, pro: 1, elite: 2, club: 3 }
const DAY_MS = 24 * 60 * 60 * 1000

export function normalizeTier(t) {
  const s = typeof t === 'string' ? t.toLowerCase() : ''
  return PAID_TIERS.includes(s) ? s : 'free'
}

export function isSuperAdmin(user) {
  return !!user && user.emailVerified === true &&
    (user.email || '').toLowerCase() === SUPER_ADMIN_EMAIL
}

// users/{uid}: subscriptionTier + subscriptionTierExpiresAt (null = lifetime).
export function subscriptionTier(userDoc, now = new Date()) {
  if (!userDoc) return 'free'
  const tier = normalizeTier(userDoc.subscriptionTier)
  if (tier === 'free') return 'free'
  const exp = toDate(userDoc.subscriptionTierExpiresAt)
  if (userDoc.subscriptionTierExpiresAt == null || (exp && exp > now)) return tier
  return 'free'
}

// partner_grants/{uid}: status 'active' and (no expiresAt or expiresAt > now).
export function grantTier(grant, now = new Date()) {
  if (!grant || grant.status !== 'active') return 'free'
  const exp = toDate(grant.expiresAt)
  if (grant.expiresAt != null && !(exp && exp > now)) return 'free'
  return normalizeTier(grant.tier)
}

function higher(a, b) { return RANK[a] >= RANK[b] ? a : b }

// -> { allowed, tier, source: 'subscription'|'grant'|'admin'|null }
export function resolveAccess({ user, userDoc, grant, now = new Date() }) {
  const sub = subscriptionTier(userDoc, now)
  const gr = grantTier(grant, now)
  let tier = higher(sub, gr)
  let source = tier === 'free' ? null : (RANK[sub] >= RANK[gr] ? 'subscription' : 'grant')
  if (isSuperAdmin(user)) {
    if (tier === 'free') source = 'admin'
    tier = higher(tier, 'elite')
  }
  return { allowed: tier !== 'free', tier, source }
}

// Pro: 90 days, Elite/Club: all history. Free never reaches the dashboard but
// the app's 30-day window is kept for completeness.
export function historyCutoff(tier, now = new Date()) {
  if (tier === 'elite' || tier === 'club') return null
  return new Date(now.getTime() - (tier === 'pro' ? 90 : 30) * DAY_MS)
}

// The app shows stored AI analysis to any paid tier (quota only limits
// generating new ones, which the web never does).
export function canSeeAiAnalysis(tier) { return PAID_TIERS.includes(tier) }

// 'on' | 'admin_only' | 'off'; legacy booleans; missing/unknown -> admin_only.
export function flagMode(flags, key = 'web_dashboard') {
  const v = flags ? flags[key] : undefined
  if (v === 'on' || v === true) return 'on'
  if (v === 'off' || v === false) return 'off'
  return 'admin_only'
}

export function flagAllows(mode, user) {
  if (mode === 'on') return true
  if (mode === 'off') return false
  return isSuperAdmin(user)
}
