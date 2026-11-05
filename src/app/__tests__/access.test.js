import { describe, it, expect } from 'vitest'
import { resolveAccess, historyCutoff, flagMode, flagAllows, canSeeAiAnalysis, isSuperAdmin } from '../access.js'

const now = new Date('2026-11-03T12:00:00Z')
const future = new Date('2026-12-01T00:00:00Z')
const past = new Date('2026-10-01T00:00:00Z')
const ts = (d) => ({ toDate: () => d })
const user = { email: 'a@b.com', emailVerified: true }

describe('resolveAccess', () => {
  it('lets active paid tiers in', () => {
    const r = resolveAccess({ user, userDoc: { subscriptionTier: 'pro', subscriptionTierExpiresAt: ts(future) }, now })
    expect(r).toEqual({ allowed: true, tier: 'pro', source: 'subscription' })
  })
  it('treats null expiry as lifetime', () => {
    expect(resolveAccess({ user, userDoc: { subscriptionTier: 'elite', subscriptionTierExpiresAt: null }, now }).tier).toBe('elite')
  })
  it('locks expired and free users', () => {
    expect(resolveAccess({ user, userDoc: { subscriptionTier: 'club', subscriptionTierExpiresAt: ts(past) }, now }).allowed).toBe(false)
    expect(resolveAccess({ user, userDoc: { subscriptionTier: 'free' }, now }).allowed).toBe(false)
    expect(resolveAccess({ user, userDoc: null, grant: null, now }).allowed).toBe(false)
  })
  it('accepts an active grant and takes the higher tier', () => {
    const grant = { status: 'active', tier: 'elite', expiresAt: ts(future) }
    const r = resolveAccess({ user, userDoc: { subscriptionTier: 'pro', subscriptionTierExpiresAt: null }, grant, now })
    expect(r.tier).toBe('elite')
    expect(r.source).toBe('grant')
  })
  it('rejects expired, revoked grants; accepts grant without expiry', () => {
    expect(resolveAccess({ user, grant: { status: 'active', tier: 'pro', expiresAt: ts(past) }, now }).allowed).toBe(false)
    expect(resolveAccess({ user, grant: { status: 'revoked', tier: 'pro' }, now }).allowed).toBe(false)
    expect(resolveAccess({ user, grant: { status: 'active', tier: 'pro' }, now }).allowed).toBe(true)
  })
  it('super admin needs a verified email', () => {
    const admin = { email: 'Magsud94@gmail.com', emailVerified: true }
    expect(resolveAccess({ user: admin, now })).toEqual({ allowed: true, tier: 'elite', source: 'admin' })
    expect(isSuperAdmin({ email: 'magsud94@gmail.com', emailVerified: false })).toBe(false)
  })
  it('handles ISO string expiry', () => {
    expect(resolveAccess({ user, userDoc: { subscriptionTier: 'pro', subscriptionTierExpiresAt: '2026-12-01T00:00:00Z' }, now }).allowed).toBe(true)
  })
})

describe('tier helpers', () => {
  it('history window', () => {
    expect(historyCutoff('elite', now)).toBeNull()
    expect(historyCutoff('club', now)).toBeNull()
    expect(historyCutoff('pro', now).toISOString()).toBe('2026-08-05T12:00:00.000Z')
  })
  it('ai analysis for paid only', () => {
    expect(canSeeAiAnalysis('pro')).toBe(true)
    expect(canSeeAiAnalysis('free')).toBe(false)
  })
  it('feature flag semantics', () => {
    expect(flagMode(null, 'leak_detector')).toBe('admin_only')
    expect(flagMode({}, 'leak_detector')).toBe('admin_only')
    expect(flagMode({ leak_detector: 'on' }, 'leak_detector')).toBe('on')
    expect(flagMode({ leak_detector: false }, 'leak_detector')).toBe('off')
    const admin = { email: 'magsud94@gmail.com', emailVerified: true }
    expect(flagAllows('admin_only', user)).toBe(false)
    expect(flagAllows('admin_only', admin)).toBe(true)
    expect(flagAllows('off', admin)).toBe(false)
    expect(flagAllows('on', user)).toBe(true)
  })
})
