import { describe, it, expect, vi } from 'vitest'
import { fetchSyncedTier, mergeAccess, recheckResult, SYNC_URL, SYNC_TIMEOUT_MS } from '../data/planCheck.js'
import { PLANS, priceLines } from '../plans.js'
import { translations } from '../strings.js'

const now = 1_800_000_000_000
const resp = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body })
const getToken = async () => 'tok'
const run = (fetchImpl, o = {}) => fetchSyncedTier(getToken, { fetchImpl, now, ...o })

describe('fetchSyncedTier', () => {
  it('posts to the Cloud Function with the bearer token', async () => {
    const f = vi.fn(async () => resp(200, { tier: 'pro', expiresAtMs: now + 1000, inTrial: true }))
    const r = await run(f)
    expect(r).toEqual({ ok: true, tier: 'pro', expiresAtMs: now + 1000, inTrial: true })
    expect(f.mock.calls[0][0]).toBe(SYNC_URL)
    expect(f.mock.calls[0][1].method).toBe('POST')
    expect(f.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
  })
  it('null expiry is lifetime; expired paid tier is free; unknown tier is free', async () => {
    expect((await run(async () => resp(200, { tier: 'elite', expiresAtMs: null }))).tier).toBe('elite')
    expect((await run(async () => resp(200, { tier: 'club', expiresAtMs: now - 1 }))).tier).toBe('free')
    expect((await run(async () => resp(200, { tier: 'gold' }))).tier).toBe('free')
  })
  it('502 rc_unavailable and bad bodies are unavailable', async () => {
    expect(await run(async () => resp(502, { error: 'rc_unavailable' }))).toEqual({ ok: false, reason: 'unavailable' })
    expect(await run(async () => ({ ok: true, json: async () => { throw new Error('x') } }))).toEqual({ ok: false, reason: 'unavailable' })
  })
  it('network errors are reported', async () => {
    expect(await run(async () => { throw new Error('offline') })).toEqual({ ok: false, reason: 'network' })
    expect(await fetchSyncedTier(async () => { throw new Error('no token') }, { fetchImpl: vi.fn() })).toEqual({ ok: false, reason: 'network' })
  })
  it('times out and aborts the request', async () => {
    let signal
    const f = (url, init) => new Promise((_, reject) => {
      signal = init.signal
      init.signal.addEventListener('abort', () => reject(new Error('aborted')))
    })
    const r = await run(f, { timeoutMs: 20 })
    expect(r).toEqual({ ok: false, reason: 'timeout' })
    expect(signal.aborted).toBe(true)
    expect(SYNC_TIMEOUT_MS).toBe(6000)
  })
})

describe('mergeAccess', () => {
  const free = { allowed: false, tier: 'free', source: null }
  it('local access wins and never calls for more', () => {
    expect(mergeAccess({ allowed: true, tier: 'pro', source: 'grant' }, null))
      .toEqual({ allowed: true, tier: 'pro', source: 'grant', checkFailed: false })
  })
  it('a paid synced tier lets the user in', () => {
    expect(mergeAccess(free, { ok: true, tier: 'elite' }))
      .toEqual({ allowed: true, tier: 'elite', source: 'subscription', checkFailed: false })
  })
  it('synced free stays on plans without a failure note', () => {
    const m = mergeAccess(free, { ok: true, tier: 'free' })
    expect(m.allowed).toBe(false)
    expect(m.checkFailed).toBe(false)
    expect(recheckResult(m)).toBe('still_free')
  })
  it('failure or no result is a failed check', () => {
    expect(mergeAccess(free, { ok: false, reason: 'timeout' }).checkFailed).toBe(true)
    expect(recheckResult(mergeAccess(free, { ok: false, reason: 'network' }))).toBe('failed')
    expect(mergeAccess(free, null).checkFailed).toBe(true)
    expect(recheckResult(mergeAccess(free, { ok: true, tier: 'pro' }))).toBe('subscribed')
  })
})

describe('plans catalogue', () => {
  it('matches the app fallback prices and has strings for every key', () => {
    expect(PLANS.map((p) => p.id)).toEqual(['pro', 'elite', 'club'])
    expect(PLANS.find((p) => p.best).id).toBe('elite')
    expect(PLANS.map((p) => [p.prices.monthly, p.prices.annual])).toEqual([['$19.99', '$159.99'], ['$24.99', '$189.99'], ['$59.99', '$449.99']])
    for (const p of PLANS) {
      for (const k of [`${p.id}.name`, `${p.id}.tagline`, ...p.features.map((f) => `f.${f}`)]) {
        expect(translations.en[`app.plans.${k}`], k).toBeTruthy()
      }
    }
  })
  it('price lines swap with the billing period', () => {
    expect(priceLines(PLANS[0], 'annual')).toEqual({ primary: '$159.99', primaryPeriod: 'year', secondary: '$19.99', secondaryPeriod: 'month' })
    expect(priceLines(PLANS[0], 'monthly').primary).toBe('$19.99')
  })
  it('does not state a trial length', () => {
    const text = Object.entries(translations.en).filter(([k]) => k.startsWith('app.plans.')).map(([, v]) => v).join(' ')
    expect(text).not.toMatch(/trial|free for/i)
  })
})
