import './_admin.js'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'
import { requireUser } from './_auth.js'
import { resolveTier, monthKey, exportLimit, currentUsage, consume, EXPORT_KINDS } from './_tier.js'

function view(tier, month, usage, limit) {
  return {
    tier,
    month,
    hand: { used: usage.hand, limit },
    session: { used: usage.session, limit },
  }
}

function parseBody(req) {
  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
  const count = b.count === undefined ? 1 : b.count
  if (!EXPORT_KINDS.includes(b.kind) || !Number.isInteger(count) || count < 1 || count > 100) return null
  return { kind: b.kind, count }
}

async function consumeQuota(uid, kind, count, limit, month) {
  const ref = getFirestore().collection('export_quota').doc(uid)
  return getFirestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    const usage = currentUsage(snap.exists ? snap.data() : null, month)
    const r = consume(usage, kind, count, limit)
    if (r.ok) tx.set(ref, { month, ...r.usage, updatedAt: FieldValue.serverTimestamp() })
    return r
  })
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }
  const decoded = await requireUser(req, res)
  if (!decoded) return

  try {
    const tier = await resolveTier(decoded)
    if (tier === 'free') return res.status(403).json({ error: 'subscription_required' })
    const month = monthKey()
    const limit = exportLimit(tier)

    if (req.method === 'GET') {
      if (limit == null) return res.status(200).json(view(tier, month, { hand: 0, session: 0 }, null))
      const snap = await getFirestore().collection('export_quota').doc(decoded.uid).get()
      return res.status(200).json(view(tier, month, currentUsage(snap.exists ? snap.data() : null, month), limit))
    }

    const body = parseBody(req)
    if (!body) return res.status(400).json({ error: 'invalid_request' })
    if (limit == null) return res.status(200).json(view(tier, month, { hand: 0, session: 0 }, null))
    const r = await consumeQuota(decoded.uid, body.kind, body.count, limit, month)
    const state = view(tier, month, r.usage, limit)
    return r.ok ? res.status(200).json(state) : res.status(429).json({ error: 'quota_exceeded', ...state })
  } catch (err) {
    console.error('export-quota failed:', err)
    return res.status(500).json({ error: 'internal_error' })
  }
}
