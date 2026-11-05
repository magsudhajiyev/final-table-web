import { describe, it, expect, vi, beforeEach } from 'vitest'

// In-memory fake Firestore: nothing here can reach production.
const store = { users: [], tokens: [], campaigns: new Map(), writes: [], delivered: new Set(), userDocs: {}, failNext: false }
const mkDoc = (id, data) => ({ id, get: (f) => data[f], data: () => data })

vi.mock('../_admin.js', () => ({ default: {} }))
vi.mock('../_auth.js', () => ({
  requireAdmin: vi.fn(async (req) => req.admin || null),
  requireSuperAdmin: vi.fn(async (req) => req.superAdmin || null),
}))
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'TS', delete: () => 'DEL' },
  getFirestore: () => ({
    getAll: async (...refs) => refs.map((r) => ({ exists: store.delivered.has(r._id) })),
    runTransaction: async (fn) => fn({
      get: async (ref) => ref.get(),
      update: (ref, d) => store.campaigns.set(ref._id, { ...store.campaigns.get(ref._id), ...d }),
    }),
    collection: (name) => ({
      select: () => ({ get: async () => ({ docs: name === 'users' ? store.users : store.tokens }) }),
      where: () => ({
        limit: () => ({ get: async () => ({ empty: store.tokens.length === 0 }) }),
        select: () => ({ get: async () => ({ size: 0, docs: [] }) }),
      }),
      doc: (id) => ({
        get: async () => name === 'users'
          ? (store.userDocs[id] ? { exists: true, get: (f) => store.userDocs[id][f] } : { exists: false })
          : (store.campaigns.has(id)
          ? { exists: true, id, data: () => store.campaigns.get(id) } : { exists: false }),
        create: async (d) => {
          if (store.campaigns.has(id)) throw Object.assign(new Error('exists'), { code: 6 })
          store.campaigns.set(id, d)
        },
        update: async (d) => store.campaigns.set(id, { ...store.campaigns.get(id), ...d }),
        _name: name, _id: id,
      }),
    }),
    batch: () => {
      const ops = []
      return { set: (ref, d) => ops.push([ref._name, ref._id, d]), commit: async () => {
        if (store.failNext) { store.failNext = false; throw new Error('boom') }
        store.writes.push(...ops)
      } }
    },
  }),
}))

import handler from '../admin-push.js'

const res = () => ({ code: 0, body: null, status(c) { this.code = c; return this }, json(b) { this.body = b; return this } })
const call = async (body, who = { admin: { uid: 'adm' }, superAdmin: { uid: 'adm' } }) => {
  const r = res()
  await handler({ method: 'POST', body, ...who }, r)
  return r
}
const content = { title: 'Hello', body: 'World', category: 'service', audience: 'all', tapAction: 'daily_challenge' }
const KEY = 'abcdefghijklmnop1234'

beforeEach(() => {
  store.users = [mkDoc('u1', { notif: {} }), mkDoc('u2', { notif: { master: false } }), mkDoc('u3', { notif: {} })]
  store.tokens = [mkDoc('t1', { userId: 'u1' }), mkDoc('t2', { userId: 'u2' }), mkDoc('t3', { userId: 'adm' })]
  store.campaigns = new Map()
  store.writes = []
  store.delivered = new Set()
  store.userDocs = {}
  store.failNext = false
})

describe('admin-push', () => {
  it('rejects non-POST and unauthenticated callers', async () => {
    const r = res()
    await handler({ method: 'GET' }, r)
    expect(r.code).toBe(405)
    const r2 = await call({ action: 'preview', ...content }, {})
    expect(r2.code).toBe(0) // guard answered (mocked) and handler stopped
    expect(store.writes).toHaveLength(0)
  })
  it('send is super-admin only', async () => {
    const r = await call({ action: 'send', ...content, confirmCount: 1, idempotencyKey: KEY }, { admin: { uid: 'x' } })
    expect(store.writes).toHaveLength(0)
    expect(r.body).toBeNull()
  })
  it('preview returns exact counts and reasons', async () => {
    const r = await call({ action: 'preview', ...content })
    expect(r.code).toBe(200)
    expect(r.body.recipients).toBe(1)
    expect(r.body.excluded.master_off).toBe(1)
    expect(r.body.excluded.no_fcm_token).toBe(1)
  })
  it('test sends only to the caller with the mirrored doc shapes', async () => {
    const r = await call({ action: 'test', ...content })
    expect(r.code).toBe(200)
    expect(store.writes.map((w) => w[0]).sort()).toEqual(['notification_events', 'user_notifications'])
    const notif = store.writes.find((w) => w[0] === 'user_notifications')[2]
    expect(notif.userId).toBe('adm')
    expect(notif.data.action).toBe('daily_challenge')
    expect(store.campaigns.size).toBe(0)
  })
  it('send validates key and confirm count', async () => {
    expect((await call({ action: 'send', ...content, confirmCount: 1, idempotencyKey: 'short' })).code).toBe(400)
    expect((await call({ action: 'send', ...content, idempotencyKey: KEY })).code).toBe(400)
  })
  it('send rejects when the count changed materially', async () => {
    const r = await call({ action: 'send', ...content, confirmCount: 50, idempotencyKey: KEY })
    expect(r.code).toBe(409)
    expect(r.body.recipients).toBe(1)
    expect(store.writes).toHaveLength(0)
    expect(store.campaigns.size).toBe(0)
  })
  it('send delivers once and a repeat with the same key is a no-op', async () => {
    const body = { action: 'send', ...content, confirmCount: 1, idempotencyKey: KEY }
    const first = await call(body)
    expect(first.code).toBe(200)
    expect(first.body.sent).toBe(1)
    const written = store.writes.length
    expect(written).toBe(2)
    expect(store.campaigns.get(KEY).status).toBe('sent')
    const second = await call(body)
    expect(second.body.duplicate).toBe(true)
    expect(store.writes.length).toBe(written)
  })
  it('promotional send reaches nobody without opt-in', async () => {
    const r = await call({ action: 'send', ...content, category: 'promotional', confirmCount: 1, idempotencyKey: KEY })
    expect(r.code).toBe(409)
    expect(r.body.recipients).toBe(0)
  })

  it('test uses the admin real timezone for dayKey', async () => {
    store.userDocs.adm = { 'notif.tzOffsetMinutes': 14 * 60 }
    await call({ action: 'test', ...content })
    const ev = store.writes.find((w) => w[0] === 'notification_events')[2]
    const utc = new Date().toISOString().slice(0, 10)
    const plus14 = new Date(Date.now() + 14 * 3600000).toISOString().slice(0, 10)
    expect(ev.dayKey).toBe(plus14)
    expect([utc, plus14]).toContain(ev.dayKey)
  })

  describe('selected audience', () => {
    const sel = { ...content, audience: 'selected' }
    beforeEach(() => {
      store.users = [
        mkDoc('u1', { displayName: 'Mihai Pop', email: 'm@x.io', notif: {} }),
        mkDoc('u2', { displayName: 'Mihai Off', notif: { master: false } }),
        mkDoc('u3', { displayName: 'Other', notif: {} }),
      ]
      store.tokens = [mkDoc('t1', { userId: 'u1' }), mkDoc('t2', { userId: 'u2' }), mkDoc('t3', { userId: 'u3' })]
    })
    it('search works for admin and writes nothing', async () => {
      const r = await call({ action: 'search', query: ' mihai ' })
      expect(r.code).toBe(200)
      expect(r.body.rows.map((x) => x.uid).sort()).toEqual(['u1', 'u2'])
      expect(r.body.rows.find((x) => x.uid === 'u2').master).toBe(false)
      expect(r.body.rows[0].notif).toBeUndefined()
      expect(store.writes).toHaveLength(0)
      expect(store.campaigns.size).toBe(0)
    })
    it('search refuses unauthenticated callers', async () => {
      const r = await call({ action: 'search', query: 'mihai' }, {})
      expect(r.body).toBeNull()
      expect(store.writes).toHaveLength(0)
    })
    it('send delivers only to picked users', async () => {
      const r = await call({ action: 'send', ...sel, uids: ['u1', 'u2'], confirmCount: 1, idempotencyKey: KEY })
      expect(r.code).toBe(200)
      expect(r.body.sent).toBe(1)
      const ids = store.writes.filter((w) => w[0] === 'user_notifications').map((w) => w[2].userId)
      expect(ids).toEqual(['u1'])
      expect(store.campaigns.get(KEY).recipientUids).toEqual(['u1'])
    })
    it('count check is strict', async () => {
      const r = await call({ action: 'send', ...sel, uids: ['u1', 'u2'], confirmCount: 2, idempotencyKey: KEY })
      expect(r.code).toBe(409)
      expect(r.body.recipients).toBe(1)
      expect(store.writes).toHaveLength(0)
    })
    it('preview reports the picked subset', async () => {
      const r = await call({ action: 'preview', ...sel, uids: ['u1', 'u2'] })
      expect(r.body.audienceMatched).toBe(2)
      expect(r.body.recipients).toBe(1)
    })
    it('send without uids is rejected', async () => {
      const r = await call({ action: 'send', ...sel, confirmCount: 1, idempotencyKey: KEY })
      expect(r.code).toBe(400)
    })
  })

  describe('resume', () => {
    const body = { action: 'send', ...content, confirmCount: 1, idempotencyKey: KEY }
    it('a failed send is marked failed and a retry with the same key finishes it', async () => {
      store.failNext = true
      const first = await call(body)
      expect(first.code).toBe(500)
      expect(store.campaigns.get(KEY).status).toBe('failed')
      expect(store.campaigns.get(KEY).recipientUids).toEqual(['u1'])
      // audience changed since: a new user appeared. Resume must not add them.
      store.users.push(mkDoc('u9', { notif: {} }))
      store.tokens.push(mkDoc('t9', { userId: 'u9' }))
      const retry = await call(body)
      expect(retry.code).toBe(200)
      expect(retry.body.resumed).toBe(true)
      expect(store.campaigns.get(KEY).status).toBe('sent')
      const uids = store.writes.filter((w) => w[0] === 'user_notifications').map((w) => w[2].userId)
      expect(uids).toEqual(['u1'])
    })
    it('resume skips recipients that already have their notification', async () => {
      store.campaigns.set(KEY, { ...content, status: 'failed', recipientUids: ['u1', 'u3'], counts: { recipients: 2 } })
      store.delivered.add(`${KEY}_u1`)
      const r = await call({ action: 'resume', idempotencyKey: KEY })
      expect(r.code).toBe(200)
      const uids = store.writes.filter((w) => w[0] === 'user_notifications').map((w) => w[2].userId)
      expect(uids).toEqual(['u3'])
    })
    it('a fresh sending campaign is not resumable, a stale one is, sent never is', async () => {
      store.campaigns.set(KEY, { ...content, status: 'sending', attemptAtMs: Date.now(), recipientUids: ['u1'] })
      expect((await call(body)).body.duplicate).toBe(true)
      expect(store.writes).toHaveLength(0)
      store.campaigns.set(KEY, { ...content, status: 'sending', attemptAtMs: Date.now() - 3 * 60000, recipientUids: ['u1'] })
      expect((await call(body)).body.resumed).toBe(true)
      expect(store.campaigns.get(KEY).status).toBe('sent')
      const again = await call(body)
      expect(again.body.duplicate).toBe(true)
      expect((await call({ action: 'resume', idempotencyKey: KEY })).body.duplicate).toBe(true)
    })
    it('resume needs the super admin', async () => {
      store.campaigns.set(KEY, { ...content, status: 'failed', recipientUids: ['u1'] })
      await call({ action: 'resume', idempotencyKey: KEY }, { admin: { uid: 'x' } })
      expect(store.writes).toHaveLength(0)
    })
  })
})
