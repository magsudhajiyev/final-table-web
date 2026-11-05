import { describe, it, expect } from 'vitest'
import {
  localHourOf, utcHourOfLocal, inQuietHours, dropPushEchoes, scoreHours, resolveSendTime,
  tzOffsetFromIana, kindOfEvent, MIN_SAMPLE,
} from '../_send_time_score.js'

const now = Date.UTC(2026, 10, 5, 12, 0, 0)
const at = (daysAgo, hourUtc, min = 0) =>
  Date.UTC(2026, 10, 5 - daysAgo, hourUtc, min)
const sig = (daysAgo, hourUtc, kind = 'dc', extra = {}) => ({ ts: at(daysAgo, hourUtc), kind, ...extra })

describe('hour math', () => {
  it('converts local and utc hours with whole and half-hour offsets', () => {
    expect(localHourOf(at(1, 22), 120)).toBe(0)
    expect(localHourOf(at(1, 3), -300)).toBe(22)
    expect(utcHourOfLocal(20, 120)).toBe(18)
    expect(utcHourOfLocal(20, -300)).toBe(1)
    expect(utcHourOfLocal(20, 330)).toBe(15)
  })
  it('round-trips through the scheduler floor maths for odd offsets', () => {
    for (const tz of [330, 345, -210, 60, -300, 0, 540, -570]) {
      for (let local = 0; local < 24; local++) {
        const u = utcHourOfLocal(local, tz)
        const read = Math.floor((u * 60 + tz) / 60)
        expect(((read % 24) + 24) % 24).toBe(local)
      }
    }
    expect(utcHourOfLocal(20, 345)).toBe(15)
    expect(utcHourOfLocal(20, -210)).toBe(0)
    expect(utcHourOfLocal(20, 60)).toBe(19)
    expect(utcHourOfLocal(20, -300)).toBe(1)
  })
})

describe('scoreHours', () => {
  it('smooths into circular neighbours', () => {
    const { scores } = scoreHours([sig(1, 23, 'dc')], { now, tz: 0 })
    expect(scores[23]).toBeGreaterThan(scores[0])
    expect(scores[0]).toBeGreaterThan(scores[1])
    expect(scores[0]).toBeGreaterThan(0)
    expect(scores[22]).toBeCloseTo(scores[0])
  })
  it('weights dc > activity > open and decays with age', () => {
    const h = (kind, d = 1) => scoreHours([sig(d, 10, kind)], { now }).scores[10]
    expect(h('dc')).toBeGreaterThan(h('activity'))
    expect(h('activity')).toBeGreaterThan(h('open'))
    expect(h('dc', 2)).toBeGreaterThan(h('dc', 20))
  })
  it('ignores events older than the 30 day window', () => {
    expect(scoreHours([sig(40, 10)], { now }).sample).toBe(0)
  })
})

describe('dropPushEchoes', () => {
  const push = at(1, 18)
  it('drops opens within 30 minutes after a push but keeps real intent', () => {
    const open = { ts: push + 10 * 60000, kind: 'open' }
    const lateOpen = { ts: push + 45 * 60000, kind: 'open' }
    const dc = { ts: push + 10 * 60000, kind: 'dc' }
    expect(dropPushEchoes([open, lateOpen, dc], [push])).toEqual([lateOpen, dc])
  })
  it('drops an hour bucket overlapping the window', () => {
    const bucket = { ts: push - 20 * 60000, spanMs: 3600000, kind: 'open' }
    expect(dropPushEchoes([bucket], [push])).toEqual([])
  })
})

describe('resolveSendTime', () => {
  const evening = Array.from({ length: MIN_SAMPLE }, (_, i) => sig(i + 1, 17))
  it('scored: best hour in UTC from the local pattern', () => {
    const r = resolveSendTime({ signals: evening, tz: 120, now })
    expect(r).toEqual({ hour: 17, sample: MIN_SAMPLE, source: 'scored' })
  })
  it('scored: local pattern converted back to UTC', () => {
    // 17:00 UTC events for a user at UTC+2 are local 19; result stays 17 UTC
    expect(resolveSendTime({ signals: evening, tz: 120, now }).hour).toBe(17)
  })
  it('default: 20:00 local when tz known and sample is thin', () => {
    expect(resolveSendTime({ signals: [sig(1, 5)], tz: 120, now }))
      .toEqual({ hour: 18, sample: 1, source: 'default' })
  })
  it('lastActiveAt: when tz unknown and sample is thin', () => {
    const r = resolveSendTime({ signals: [], tz: null, lastActiveMs: at(2, 9), now })
    expect(r).toEqual({ hour: 9, sample: 1, source: 'lastActiveAt' })
  })
  it('null when nothing is known', () => {
    expect(resolveSendTime({ signals: [], now })).toBeNull()
  })
  it('push-echo opens do not create a scored hour', () => {
    const push = at(1, 18)
    const opens = Array.from({ length: 8 }, (_, i) => ({ ts: at(i + 1, 18, 10), kind: 'open' }))
    const pushes = opens.map((o) => o.ts - 10 * 60000)
    const r = resolveSendTime({ signals: opens, pushTimesMs: pushes, tz: 0, now })
    expect(r.source).toBe('default')
    expect(push).toBeGreaterThan(0)
  })
})

describe('quiet hours', () => {
  // all events at local 23:00 (UTC+0): best hour 23, send hour 22 is quiet by default
  const late = Array.from({ length: 6 }, (_, i) => sig(i + 1, 23))
  it('inQuietHours handles wrap and start === end', () => {
    expect(inQuietHours(23, 22, 8)).toBe(true)
    expect(inQuietHours(3, 22, 8)).toBe(true)
    expect(inQuietHours(8, 22, 8)).toBe(false)
    expect(inQuietHours(12, 10, 14)).toBe(true)
    expect(inQuietHours(5, 6, 6)).toBe(false)
  })
  it('moves the best hour so the send hour is awake (known tz)', () => {
    const r = resolveSendTime({ signals: late, tz: 0, now })
    // 23 and 0 are excluded (send 22, 23); the smoothed neighbour wins
    expect([22 + 1, 0]).not.toContain(r.hour)
    expect(r.hour).toBe(22) // send at 21, outside quiet hours
  })
  it('keeps the best hour when the send hour is already awake', () => {
    const r = resolveSendTime({ signals: evening(), tz: 0, now })
    expect(r.hour).toBe(17)
  })
  it('respects custom quiet hours and wrap', () => {
    const r = resolveSendTime({ signals: late, tz: 0, now, quiet: { start: 20, end: 6 } })
    expect(r.hour).toBe(20) // nothing scores there; nearest awake hour to the 23:00 cluster
  })
  it('ignores quiet hours without a timezone', () => {
    expect(resolveSendTime({ signals: late, tz: null, now }).hour).toBe(23)
  })
  it('default branch also avoids quiet hours', () => {
    const r = resolveSendTime({ signals: [], tz: 0, now, quiet: { start: 17, end: 21 } })
    expect(r.source).toBe('default')
    expect(r.hour).toBe(22) // 20 and 21 would send inside 17-21; 22 is the nearest awake hour
  })
  it('no quiet hours when start equals end', () => {
    expect(resolveSendTime({ signals: late, tz: 0, now, quiet: { start: 0, end: 0 } }).hour).toBe(23)
  })
})
function evening() { return Array.from({ length: MIN_SAMPLE }, (_, i) => sig(i + 1, 17)) }

describe('helpers', () => {
  it('maps events to kinds', () => {
    expect(kindOfEvent('daily_challenge_completed')).toBe('dc')
    expect(kindOfEvent('hand_logged')).toBe('activity')
    expect(kindOfEvent('$pageview')).toBe('open')
  })
  it('derives an offset from an IANA zone', () => {
    expect(tzOffsetFromIana('Asia/Kolkata', now)).toBe(330)
    expect(tzOffsetFromIana('Europe/Berlin', now)).toBe(60) // CET in November
    expect(tzOffsetFromIana('Not/AZone', now)).toBeNull()
    expect(tzOffsetFromIana('', now)).toBeNull()
  })
})
