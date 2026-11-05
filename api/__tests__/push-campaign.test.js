import { describe, it, expect } from 'vitest'
import {
  validateContent, selectRecipients, countChangedMaterially, dayKeyFor,
  buildNotificationDoc, buildEventDoc, clean,
} from '../_push_campaign.js'

const base = { title: 'Hi', body: 'Hello there', category: 'service', audience: 'all', tapAction: 'open_app' }
const now = Date.UTC(2026, 10, 5)
const day = 86400000
const u = (uid, daysAgo, notif = {}, hasToken = true) =>
  ({ uid, lastActiveMs: daysAgo == null ? null : now - daysAgo * day, notif, hasToken })

describe('validateContent', () => {
  it('accepts valid input and strips html/control chars', () => {
    const r = validateContent({ ...base, title: '<b>Hi</b>\n  you' })
    expect(r.ok).toBe(true)
    expect(r.value.title).toBe('b Hi /b you')
    expect(clean('a<script>b')).not.toMatch(/[<>]/)
  })
  it('enforces lengths, enums and https images', () => {
    expect(validateContent({ ...base, title: 'x'.repeat(66) }).ok).toBe(false)
    expect(validateContent({ ...base, body: 'x'.repeat(241) }).ok).toBe(false)
    expect(validateContent({ ...base, body: '  ' }).ok).toBe(false)
    expect(validateContent({ ...base, category: 'spam' }).ok).toBe(false)
    expect(validateContent({ ...base, audience: 'tier_pro' }).ok).toBe(false)
    expect(validateContent({ ...base, tapAction: 'view_club' }).ok).toBe(false)
    expect(validateContent({ ...base, tapAction: 'constructor' }).ok).toBe(false)
    expect(validateContent({ ...base, imageUrl: 'http://x.com/a.png' }).ok).toBe(false)
    expect(validateContent({ ...base, imageUrl: 'javascript:alert(1)' }).ok).toBe(false)
    expect(validateContent({ ...base, imageUrl: 'https://finaltable.io/a.png' }).ok).toBe(true)
    expect(validateContent({ ...base, locale: '12' }).ok).toBe(false)
  })
})

describe('selectRecipients', () => {
  const users = [
    u('a', 1), u('b', 10), u('c', 40), u('d', 1, { master: false }),
    u('e', 1, { offers: true }), u('f', 20, { offers: true, locale: 'de-DE' }),
    u('g', 1, {}, false), u('h', null),
  ]
  const run = (o) => selectRecipients(users, { category: 'service', audience: 'all', now, ...o })

  it('service respects master and tokens', () => {
    const r = run({})
    expect(r.recipients).toEqual(['a', 'b', 'c', 'e', 'f', 'h'])
    expect(r.preview.excluded.master_off).toBe(1)
    expect(r.preview.excluded.no_fcm_token).toBe(1)
  })
  it('promotional requires explicit offers opt-in', () => {
    const r = run({ category: 'promotional' })
    expect(r.recipients).toEqual(['e', 'f'])
    expect(r.preview.excluded.no_offers_opt_in).toBe(5)
  })
  it('activity audiences use lastActiveAt', () => {
    expect(run({ audience: 'active7' }).recipients).toEqual(['a', 'e'])
    expect(run({ audience: 'active30' }).recipients).toEqual(['a', 'b', 'e', 'f'])
    expect(run({ audience: 'lapsed14' }).recipients).toEqual(['c', 'f'])
  })
  it('language filter only matches users with notif.locale and counts the rest', () => {
    const r = run({ locale: 'de' })
    expect(r.recipients).toEqual(['f'])
    expect(r.preview.excluded.no_locale).toBe(6)
  })
})

describe('misc', () => {
  it('count tolerance', () => {
    expect(countChangedMaterially(100, 101)).toBe(false)
    expect(countChangedMaterially(100, 102)).toBe(false)
    expect(countChangedMaterially(100, 103)).toBe(true)
    expect(countChangedMaterially(5, 7)).toBe(true)
  })
  it('dayKey uses tz offset with UTC fallback', () => {
    const t = Date.UTC(2026, 10, 5, 23, 0)
    expect(dayKeyFor(t, 120)).toBe('2026-11-06')
    expect(dayKeyFor(t, NaN)).toBe('2026-11-05')
  })
  it('docs match the scheduleEngagement shape', () => {
    const content = { title: 't', body: 'b', tapAction: 'daily_challenge', imageUrl: 'https://x.io/i.png' }
    const n = buildNotificationDoc({ uid: 'u', content, campaignId: 'c1', eventId: 'e1' })
    expect(n.data).toEqual({ action: 'daily_challenge', type: 'admin_campaign', notificationEventId: 'e1', campaignId: 'c1' })
    expect(n.userId).toBe('u')
    expect(n.imageUrl).toBe('https://x.io/i.png')
    expect(buildEventDoc({ uid: 'u', campaignId: 'c1', dayKey: 'd' }))
      .toMatchObject({ source: 'admin', type: 'admin_campaign', coach: 'neutral', variantId: 0 })
  })
})
