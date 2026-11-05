import './_admin.js'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'
import { requireAdmin, requireSuperAdmin } from './_auth.js'
import {
  MAX_RECIPIENTS, validateContent, searchUsers, selectRecipients, countChangedMaterially,
  dayKeyFor, recipientDocIds, buildEventDoc, buildNotificationDoc,
} from './_push_campaign.js'

// Admin push composer backend. One endpoint, POST { action, ... }:
//  - preview: exact recipient count + exclusions (admin)
//  - test:    sends ONLY to the calling admin (admin)
//  - send:    needs confirmCount + idempotencyKey (SUPER admin only: a mass send
//             is outward-facing and irreversible)
//  - search:  find users by name/username/email for hand-picked sends (admin, read-only)
//  - history: recent campaigns with sent/opened/converted counts (admin)
// Delivery reuses the scheduleEngagement pipeline: a notification_events doc +
// a user_notifications doc, which the sendPushNotification CF turns into FCM.
// push_campaigns is server-only (Admin SDK); no Firestore rule grants clients
// access, so the default deny applies.

// Up to 60s on Hobby without a vercel.json change.
export const config = { maxDuration: 60 }

const KEY_RE = /^[A-Za-z0-9_-]{16,64}$/
const RESUME_AFTER_MS = 2 * 60 * 1000 // a 'sending' campaign this old is presumed dead
const BATCH_USERS = 200 // 2 writes per recipient -> 400 per batch (cap is 500)

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }
  const body = typeof req.body === 'string' ? safeParse(req.body) : req.body || {}
  const guard = (body.action === 'send' || body.action === 'resume') ? requireSuperAdmin : requireAdmin
  const caller = await guard(req, res)
  if (!caller) return

  try {
    const db = getFirestore()
    switch (body.action) {
      case 'preview': return await preview(db, body, res)
      case 'test': return await test(db, body, caller, res)
      case 'send': return await send(db, body, caller, res)
      case 'resume':
        if (!KEY_RE.test(String(body.idempotencyKey || ''))) return res.status(400).json({ error: 'invalid idempotencyKey' })
        return await resume(db, body.idempotencyKey, res)
      case 'search': return await search(db, body, res)
      case 'history': return await history(db, res)
      default: return res.status(400).json({ error: 'Unknown action' })
    }
  } catch (err) {
    console.error('admin-push error:', err)
    return res.status(500).json({ error: 'Internal error' })
  }
}

// failed, or stuck in 'sending' past RESUME_AFTER_MS. 'sent' is final.
export function isResumable(c, now) {
  if (c.status === 'failed') return true
  return c.status === 'sending' && now - (c.attemptAtMs || 0) > RESUME_AFTER_MS
}

function safeParse(s) {
  try { return JSON.parse(s) } catch { return {} }
}

async function loadUsers(db) {
  const [usersSnap, tokenSnap] = await Promise.all([
    db.collection('users').select('lastActiveAt', 'notif').get(),
    db.collection('fcm_tokens').select('userId').get(),
  ])
  const withToken = new Set(tokenSnap.docs.map((d) => d.get('userId')))
  return usersSnap.docs.map((d) => {
    const la = d.get('lastActiveAt')
    return {
      uid: d.id,
      lastActiveMs: la && typeof la.toMillis === 'function' ? la.toMillis() : null,
      notif: d.get('notif') || {},
      hasToken: withToken.has(d.id),
    }
  })
}

// Small loader for the picker: names + the two consent flags, no hand data.
async function loadSearchUsers(db) {
  const [usersSnap, tokenSnap] = await Promise.all([
    db.collection('users').select('displayName', 'username', 'email', 'lastActiveAt', 'notif.master', 'notif.offers').get(),
    db.collection('fcm_tokens').select('userId').get(),
  ])
  const withToken = new Set(tokenSnap.docs.map((d) => d.get('userId')))
  return usersSnap.docs.map((d) => {
    const la = d.get('lastActiveAt')
    return {
      uid: d.id,
      displayName: d.get('displayName'),
      username: d.get('username'),
      email: d.get('email'),
      lastActiveMs: la && typeof la.toMillis === 'function' ? la.toMillis() : null,
      notif: d.get('notif') || {},
      hasToken: withToken.has(d.id),
    }
  })
}

async function search(db, body, res) {
  const query = String(body.query ?? '').trim().slice(0, 100)
  if (query.length < 2) return res.status(200).json({ rows: [] })
  return res.status(200).json({ rows: searchUsers(await loadSearchUsers(db), query) })
}

function parseContent(body, res) {
  const v = validateContent(body)
  if (!v.ok) { res.status(400).json({ error: v.error }); return null }
  return v.value
}

async function preview(db, body, res) {
  const content = parseContent(body, res)
  if (!content) return
  const users = await loadUsers(db)
  const { preview: p, recipients } = selectRecipients(users, { ...content, now: Date.now() })
  // Hand-picked sends name the real recipients in the confirm box.
  return res.status(200).json({ ...p, maxRecipients: MAX_RECIPIENTS, ...(content.audience === 'selected' ? { recipientUids: recipients } : {}) })
}

// skipDelivered (resume): leave recipients whose notification already exists
// untouched, so their event's openedAt/sentAt are never overwritten.
async function deliver(db, allUids, content, campaignId, tzByUid, now, skipDelivered = false) {
  const uids = skipDelivered ? await undelivered(db, allUids, campaignId) : allUids
  for (let i = 0; i < uids.length; i += BATCH_USERS) {
    const batch = db.batch()
    for (const uid of uids.slice(i, i + BATCH_USERS)) {
      const id = recipientDocIds(campaignId, uid)
      const ts = FieldValue.serverTimestamp()
      batch.set(db.collection('notification_events').doc(id), {
        ...buildEventDoc({ uid, campaignId, dayKey: dayKeyFor(now, tzByUid[uid]) }),
        sentAt: ts, createdAt: ts,
      })
      batch.set(db.collection('user_notifications').doc(id), {
        ...buildNotificationDoc({ uid, content, campaignId, eventId: id }),
        createdAt: ts,
      })
    }
    await batch.commit()
  }
}

async function undelivered(db, uids, campaignId) {
  const out = []
  for (let i = 0; i < uids.length; i += 300) {
    const chunk = uids.slice(i, i + 300)
    const docs = await db.getAll(...chunk.map((u) => db.collection('user_notifications').doc(recipientDocIds(campaignId, u))))
    docs.forEach((d, j) => { if (!d.exists) out.push(chunk[j]) })
  }
  return out
}

async function test(db, body, caller, res) {
  const content = parseContent(body, res)
  if (!content) return
  const tokens = await db.collection('fcm_tokens').where('userId', '==', caller.uid).limit(1).get()
  if (tokens.empty) {
    return res.status(400).json({ error: 'Your account has no FCM token. Open the app signed in as this admin first.' })
  }
  const me = await db.collection('users').doc(caller.uid).get()
  const tz = me.exists ? Number(me.get('notif.tzOffsetMinutes')) : NaN
  const campaignId = `test_${Date.now()}`
  await deliver(db, [caller.uid], content, campaignId, { [caller.uid]: tz }, Date.now())
  return res.status(200).json({ sent: 1, campaignId })
}

const tzMap = (users) => Object.fromEntries(users.map((u) => [u.uid, Number(u.notif.tzOffsetMinutes)]))

async function send(db, body, caller, res) {
  const content = parseContent(body, res)
  if (!content) return
  const key = body.idempotencyKey
  if (!KEY_RE.test(String(key || ''))) return res.status(400).json({ error: 'invalid idempotencyKey' })
  if (!Number.isInteger(body.confirmCount) || body.confirmCount < 1) {
    return res.status(400).json({ error: 'confirmCount required' })
  }

  const ref = db.collection('push_campaigns').doc(key)
  const existing = await ref.get()
  if (existing.exists) {
    return isResumable(existing.data(), Date.now()) ? resume(db, key, res) : duplicate(res, existing)
  }

  const now = Date.now()
  const users = await loadUsers(db)
  const { recipients } = selectRecipients(users, { ...content, now })
  if (recipients.length > MAX_RECIPIENTS) {
    return res.status(400).json({ error: 'too_many_recipients', recipients: recipients.length, max: MAX_RECIPIENTS })
  }
  // Hand-picked sends must match the confirmed count exactly.
  const changed = content.audience === 'selected'
    ? recipients.length !== body.confirmCount
    : countChangedMaterially(body.confirmCount, recipients.length)
  if (recipients.length === 0 || changed) {
    return res.status(409).json({ error: 'count_changed', recipients: recipients.length })
  }

  try {
    await ref.create({
      authorUid: caller.uid, authorEmail: caller.email || null, ...content,
      confirmCount: body.confirmCount, recipientUids: recipients,
      counts: { recipients: recipients.length, sent: 0 },
      status: 'sending', attemptAtMs: now, createdAt: FieldValue.serverTimestamp(),
    })
  } catch (err) {
    if (err.code === 6) return duplicate(res, await ref.get()) // ALREADY_EXISTS: lost the race
    throw err
  }
  return finish(db, ref, key, content, recipients, tzMap(users), now, res)
}

async function finish(db, ref, key, content, uids, tzByUid, now, res, skipDelivered = false) {
  try {
    await deliver(db, uids, content, key, tzByUid, now, skipDelivered)
  } catch (err) {
    await ref.update({ status: 'failed', error: String(err.message).slice(0, 300) })
    throw err
  }
  await ref.update({ status: 'sent', 'counts.sent': uids.length, sentAt: FieldValue.serverTimestamp(), error: FieldValue.delete() })
  return res.status(200).json({ sent: uids.length, campaignId: key, resumed: skipDelivered })
}

// Finishes a failed or stalled campaign from its STORED content and recipient
// list (never re-selects, so nobody new is added). A transaction claims the
// resume so two concurrent retries cannot both run.
async function resume(db, key, res) {
  const ref = db.collection('push_campaigns').doc(key)
  const now = Date.now()
  const claimed = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists || !isResumable(snap.data(), now)) return null
    tx.update(ref, { status: 'sending', attemptAtMs: now })
    return snap.data()
  })
  if (!claimed) return duplicate(res, await ref.get())
  const content = {
    title: claimed.title, body: claimed.body, category: claimed.category, audience: claimed.audience,
    tapAction: claimed.tapAction, imageUrl: claimed.imageUrl || null, locale: claimed.locale || null,
  }
  const users = await loadUsers(db)
  return finish(db, ref, key, content, claimed.recipientUids || [], tzMap(users), now, res, true)
}

function duplicate(res, snap) {
  const d = snap.data()
  return res.status(200).json({ duplicate: true, status: d.status, sent: d.counts?.sent ?? 0, campaignId: snap.id })
}

async function history(db, res) {
  const snap = await db.collection('push_campaigns').orderBy('createdAt', 'desc').limit(30).get()
  const ms = (t) => (t && typeof t.toMillis === 'function' ? t.toMillis() : null)
  const rows = await Promise.all(snap.docs.map(async (doc) => {
    const d = doc.data()
    const ev = await db.collection('notification_events')
      .where('campaignId', '==', doc.id).select('openedAt', 'convertedWithin2h').get()
    return {
      id: doc.id, title: d.title, body: d.body, category: d.category, audience: d.audience,
      locale: d.locale || null, tapAction: d.tapAction, status: d.status, createdAt: ms(d.createdAt), canResume: isResumable(d, Date.now()),
      recipients: d.counts?.recipients ?? 0, sent: ev.size,
      opened: ev.docs.filter((e) => e.get('openedAt')).length,
      converted: ev.docs.filter((e) => e.get('convertedWithin2h') === true).length,
    }
  }))
  return res.status(200).json({ rows })
}
