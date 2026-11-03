import { describe, it, expect } from 'vitest'
import { sessionCacheKey, needsRefetch, isEligibleSession, isAnalyzableHand, loadAllHands, storeKey } from '../data/allHandsLogic.js'

const now = new Date('2026-11-03T12:00:00Z')
const old = (o = {}) => ({ id: 's1', totalHands: 10, handsLogged: 10, start: new Date('2026-10-01T10:00:00Z'), end: new Date('2026-10-01T14:00:00Z'), ...o })

describe('cache key + staleness', () => {
  it('key changes with totalHands, handsLogged and endTime', () => {
    const k = sessionCacheKey(old())
    expect(sessionCacheKey(old({ totalHands: 11 }))).not.toBe(k)
    expect(sessionCacheKey(old({ handsLogged: 9 }))).not.toBe(k)
    expect(sessionCacheKey(old({ end: new Date('2026-10-01T15:00:00Z') }))).not.toBe(k)
    expect(sessionCacheKey(old())).toBe(k)
  })
  it('fresh matching entry of an old session is reused', () => {
    const s = old()
    expect(needsRefetch({ key: sessionCacheKey(s) }, s, now)).toBe(false)
  })
  it('missing or mismatched entry refetches', () => {
    expect(needsRefetch(null, old(), now)).toBe(true)
    expect(needsRefetch({ key: 'x' }, old(), now)).toBe(true)
  })
  it('live and last-24h sessions always refetch', () => {
    const live = old({ isLive: true })
    expect(needsRefetch({ key: sessionCacheKey(live) }, live, now)).toBe(true)
    const recent = old({ end: new Date('2026-11-03T06:00:00Z') })
    expect(needsRefetch({ key: sessionCacheKey(recent) }, recent, now)).toBe(true)
    const noEnd = old({ end: null, start: new Date('2026-10-01T00:00:00Z') })
    expect(needsRefetch({ key: sessionCacheKey(noEnd) }, noEnd, now)).toBe(false)
  })
  it('store key is per user', () => { expect(storeKey('u', 's')).toBe('u:s') })
})

describe('leak-detector filters', () => {
  it('sessions', () => {
    expect(isEligibleSession(old())).toBe(true)
    expect(isEligibleSession(old({ isTutorial: true }))).toBe(false)
    expect(isEligibleSession(old({ isIndividualSession: true }))).toBe(false)
    expect(isEligibleSession(old({ totalHands: 0 }))).toBe(false)
  })
  it('hands', () => {
    const h = { heroSeatNumber: 1, actions: [{ player: 1 }] }
    expect(isAnalyzableHand(h)).toBe(true)
    expect(isAnalyzableHand({ ...h, completeness: 'full' })).toBe(true)
    expect(isAnalyzableHand({ ...h, completeness: 'reconstructed' })).toBe(false)
    expect(isAnalyzableHand({ ...h, isScouted: true })).toBe(false)
    expect(isAnalyzableHand({ ...h, heroSeatNumber: null })).toBe(false)
    expect(isAnalyzableHand({ ...h, actions: [] })).toBe(false)
  })
})

describe('loadAllHands', () => {
  const mk = (i) => old({ id: `s${i}`, start: new Date(2026, 8, i + 1), end: new Date(2026, 8, i + 1, 4) })
  const hand = { heroSeatNumber: 1, actions: [{ player: 1 }] }
  it('loads newest first in batches of 5, uses cache, reports progress', async () => {
    const sessions = Array.from({ length: 12 }, (_, i) => mk(i))
    const fetched = [], store = new Map()
    const s3 = mk(3); store.set('s3', { key: sessionCacheKey(s3), hands: [hand, hand] })
    const io = { getCached: async (id) => store.get(id), putCached: async (id, e) => { store.set(id, e) }, fetchHands: async (id) => { fetched.push(id); return [hand] } }
    const events = []
    await loadAllHands({ sessions, io, now, onProgress: (p) => events.push(p) })
    expect(fetched).not.toContain('s3')
    expect(fetched[0]).toBe('s11')
    expect(events.map((e) => e.loadedSessions)).toEqual([0, 5, 10, 12])
    const last = events[events.length - 1]
    expect(last.done).toBe(true)
    expect(last.hands).toHaveLength(13)
    expect(last.hands[0].sessionId).toBe('s11')
  })
  it('survives a broken cache', async () => {
    const io = { getCached: async () => { throw new Error('x') }, putCached: async () => { throw new Error('y') }, fetchHands: async () => [hand] }
    let last
    await loadAllHands({ sessions: [mk(1)], io, now, onProgress: (p) => { last = p } })
    expect(last.hands).toHaveLength(1)
  })
})
