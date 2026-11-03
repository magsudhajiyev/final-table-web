import { describe, it, expect } from 'vitest'
import { tierFromDocs, monthKey, exportLimit, currentUsage, consume } from '../_tier.js'

const now = new Date('2026-11-03T12:00:00Z')
const decoded = (email = 'x@y.com', verified = true) => ({ uid: 'u1', email, email_verified: verified })
const future = new Date('2027-01-01T00:00:00Z')
const past = new Date('2026-01-01T00:00:00Z')

describe('tierFromDocs', () => {
  it('free with no docs', () => {
    expect(tierFromDocs({ decoded: decoded(), userDoc: null, grant: null, now })).toBe('free')
  })
  it('paid tier with null expiry is lifetime', () => {
    const userDoc = { subscriptionTier: 'pro', subscriptionTierExpiresAt: null }
    expect(tierFromDocs({ decoded: decoded(), userDoc, grant: null, now })).toBe('pro')
  })
  it('expired subscription is free', () => {
    const userDoc = { subscriptionTier: 'elite', subscriptionTierExpiresAt: past }
    expect(tierFromDocs({ decoded: decoded(), userDoc, grant: null, now })).toBe('free')
  })
  it('higher of subscription and grant wins', () => {
    const userDoc = { subscriptionTier: 'pro', subscriptionTierExpiresAt: future }
    const grant = { status: 'active', tier: 'club', expiresAt: future }
    expect(tierFromDocs({ decoded: decoded(), userDoc, grant, now })).toBe('club')
  })
  it('revoked or expired grant ignored', () => {
    expect(tierFromDocs({ decoded: decoded(), userDoc: null, grant: { status: 'revoked', tier: 'elite' }, now })).toBe('free')
    expect(tierFromDocs({ decoded: decoded(), userDoc: null, grant: { status: 'active', tier: 'elite', expiresAt: past }, now })).toBe('free')
  })
  it('verified super admin is at least elite; unverified is not', () => {
    expect(tierFromDocs({ decoded: decoded('magsud94@gmail.com'), userDoc: null, grant: null, now })).toBe('elite')
    expect(tierFromDocs({ decoded: decoded('magsud94@gmail.com', false), userDoc: null, grant: null, now })).toBe('free')
  })
})

describe('quota helpers', () => {
  it('uses UTC month key', () => {
    expect(monthKey(new Date('2026-12-31T23:59:59Z'))).toBe('2026-12')
    expect(monthKey(new Date('2027-01-01T00:00:00Z'))).toBe('2027-01')
  })
  it('limits: pro 30, others unlimited', () => {
    expect(exportLimit('pro')).toBe(30)
    expect(exportLimit('elite')).toBeNull()
    expect(exportLimit('club')).toBeNull()
  })
  it('resets usage on month change', () => {
    expect(currentUsage({ month: '2026-10', hand: 30, session: 5 }, '2026-11')).toEqual({ hand: 0, session: 0 })
    expect(currentUsage({ month: '2026-11', hand: 3, session: 5 }, '2026-11')).toEqual({ hand: 3, session: 5 })
    expect(currentUsage(null, '2026-11')).toEqual({ hand: 0, session: 0 })
  })
  it('consume stops exactly at the limit, per kind', () => {
    let u = { hand: 29, session: 30 }
    let r = consume(u, 'hand', 1, 30)
    expect(r).toEqual({ ok: true, usage: { hand: 30, session: 30 } })
    expect(consume(r.usage, 'hand', 1, 30).ok).toBe(false)
    expect(consume(r.usage, 'session', 1, 30).ok).toBe(false)
    expect(consume({ hand: 28, session: 0 }, 'hand', 3, 30).ok).toBe(false)
  })
  it('consume with null limit never blocks', () => {
    expect(consume({ hand: 999, session: 0 }, 'hand', 5, null).ok).toBe(true)
  })
})
