import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const ph = {
  init: vi.fn(), register: vi.fn(), identify: vi.fn(), reset: vi.fn(),
  capture: vi.fn(), setPersonProperties: vi.fn(),
}
vi.mock('posthog-js', () => ({ default: ph }))

let a
const settle = () => new Promise((r) => setTimeout(r, 0))

beforeEach(async () => {
  Object.values(ph).forEach((f) => f.mockReset())
  vi.resetModules()
  a = await import('../analytics.js')
  a._resetForTests()
})
afterEach(() => { vi.unstubAllEnvs() })

describe('analytics without a key', () => {
  it('is a silent no-op and never loads posthog', async () => {
    vi.stubEnv('VITE_POSTHOG_KEY', '')
    a.initAnalytics()
    expect(() => { a.identify('u1'); a.capture('x', { a: 1 }); a.pageview('/app'); a.reset(); a.setPersonProps({ tier: 'pro' }) }).not.toThrow()
    await settle()
    expect(ph.init).not.toHaveBeenCalled()
    expect(ph.capture).not.toHaveBeenCalled()
  })
})

describe('analytics with a key', () => {
  beforeEach(() => { vi.stubEnv('VITE_POSTHOG_KEY', 'phc_test'); vi.stubEnv('VITE_POSTHOG_HOST', '') })

  it('inits with the privacy config and registers super properties', async () => {
    a.initAnalytics({ surface: 'dashboard' })
    await settle()
    const [key, cfg] = ph.init.mock.calls[0]
    expect(key).toBe('phc_test')
    expect(cfg).toMatchObject({ api_host: 'https://eu.i.posthog.com', autocapture: false, capture_pageview: false, disable_session_recording: true, person_profiles: 'identified_only', persistence: 'localStorage' })
    expect(ph.register).toHaveBeenCalledWith({ platform: 'web', surface: 'dashboard' })
  })

  it('queues calls made before the chunk loads, then flushes in order', async () => {
    a.initAnalytics()
    a.identify('u1')
    a.capture('web_dashboard_opened', { tier: 'pro' })
    expect(ph.capture).not.toHaveBeenCalled()
    await settle()
    expect(ph.identify).toHaveBeenCalledWith('u1')
    expect(ph.capture).toHaveBeenCalledWith('web_dashboard_opened', { tier: 'pro' })
  })

  it('follows auth: identify on sign-in, reset on sign-out, ignores guests and never-signed-in', async () => {
    a.initAnalytics(); await settle()
    a.syncIdentity(null)
    expect(ph.reset).not.toHaveBeenCalled()
    a.syncIdentity({ uid: 'u1', isAnonymous: false })
    expect(ph.identify).toHaveBeenCalledWith('u1')
    a.syncIdentity(null)
    expect(ph.reset).toHaveBeenCalledTimes(1)
    a.syncIdentity({ uid: 'g', isAnonymous: true })
    expect(ph.identify).toHaveBeenCalledTimes(1)
  })

  it('never throws when posthog throws', async () => {
    a.initAnalytics(); await settle()
    ph.capture.mockImplementation(() => { throw new Error('boom') })
    ph.identify.mockImplementation(() => { throw new Error('boom') })
    expect(() => { a.capture('x'); a.identify('u'); a.pageview('/app') }).not.toThrow()
  })

  it('pageview sends the given path', async () => {
    a.initAnalytics(); await settle()
    a.pageview('/app/sessions/:id')
    expect(ph.capture).toHaveBeenCalledWith('$pageview', expect.objectContaining({ $pathname: '/app/sessions/:id' }))
  })

  it('hand "via" is consumed once and defaults to direct', () => {
    a.markHandVia('list')
    expect(a.consumeHandVia()).toBe('list')
    expect(a.consumeHandVia()).toBe('direct')
  })
})
