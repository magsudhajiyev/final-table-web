import './_admin.js'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import {
  WINDOW_DAYS, resolveSendTime, hasTz, kindOfEvent, tzOffsetFromIana,
} from './_send_time_score.js'

// Daily Vercel cron (see vercel.json "crons"): finds each user's best hour to
// CONVERT and writes it to users/{uid}.notif.activeHourUtc so the hourly
// scheduleEngagement CF can send around it (Duolingo send-time optimization).
//
// Signals (scoring rules live in _send_time_score.js):
//  - Firestore, always available: Daily Challenge plays
//    (leaderboard_daily/{day}/entries/{uid}.submittedAt), poker_sessions
//    startTime, and lastActiveAt as a last-resort fallback.
//  - PostHog, when POSTHOG_PERSONAL_KEY + POSTHOG_PROJECT_ID exist: ONE grouped
//    HogQL query for all users (the 120/hr query limit forbids per-user calls).
// Opens within 30 min of a push (notification_events sentAt/openedAt) are not
// counted, so pushes do not teach themselves.
//
// Output fields are a contract with the scheduler and the app:
// notif.activeHourUtc / activeHourSampleSize / activeHourSource / sendTimeUpdatedAt.

// Up to 60s on Hobby without a vercel.json change.
export const config = { maxDuration: 60 }

const POSTHOG_HOST = 'https://eu.posthog.com'
const DAY_MS = 86400000
const HOUR_MS = 3600000
const MAX_EVENTS_PER_BUCKET = 3 // an app-open storm in one hour is one intent
const POSTHOG_EVENTS = [
  '$pageview', 'Application Opened', 'daily_challenge_opened',
  'daily_challenge_completed', 'session_ended', 'hand_logged',
]

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' })
  }
  const cronSecret = process.env.CRON_SECRET
  if (cronSecret && req.headers.authorization !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  try {
    const db = getFirestore()
    const now = Date.now()
    const since = Timestamp.fromMillis(now - WINDOW_DAYS * DAY_MS)

    const users = await loadUsers(db)
    const signals = {} // uid -> signal[]
    const add = (uid, s) => {
      if (users[uid]) (signals[uid] ||= []).push(s)
    }

    await loadDailyChallengePlays(db, now, add)
    await loadSessionStarts(db, since, add)
    const pushTimes = await loadPushTimes(db, since)
    const ph = await fetchPostHog(users)
    for (const [uid, list] of Object.entries(ph.signals)) list.forEach((s) => add(uid, s))

    const writes = []
    const counts = { scored: 0, default: 0, lastActiveAt: 0, skipped: 0 }
    for (const [uid, u] of Object.entries(users)) {
      const backfillTz = !hasTz(u.tz) && hasTz(ph.tz[uid]) ? ph.tz[uid] : null
      const tz = backfillTz ?? u.tz
      const r = resolveSendTime({
        signals: signals[uid] || [], pushTimesMs: pushTimes[uid] || [],
        tz, lastActiveMs: u.lastActiveMs, now, quiet: u.quiet,
      })
      if (!r) { counts.skipped++; continue }
      counts[r.source]++
      writes.push([uid, r, backfillTz])
    }

    await commitWrites(db, writes)
    return res.status(200).json({ posthog: ph.used, users: writes.length, ...counts })
  } catch (err) {
    console.error('cron-send-times error:', err)
    return res.status(500).json({ error: err.message })
  }
}

// uid -> { tz: minutes|null, lastActiveMs: number|null }
async function loadUsers(db) {
  const snap = await db.collection('users').select('lastActiveAt', 'notif.tzOffsetMinutes', 'notif.quietStartLocal', 'notif.quietEndLocal').get()
  const out = {}
  for (const doc of snap.docs) {
    const la = doc.get('lastActiveAt')
    const tz = doc.get('notif.tzOffsetMinutes')
    out[doc.id] = {
      tz: typeof tz === 'number' ? tz : null,
      quiet: { start: doc.get('notif.quietStartLocal'), end: doc.get('notif.quietEndLocal') },
      lastActiveMs: la && typeof la.toMillis === 'function' ? la.toMillis() : null,
    }
  }
  return out
}

// One small subcollection read per day instead of a collection-group query,
// which would need a collection-group index on submittedAt.
async function loadDailyChallengePlays(db, now, add) {
  const days = []
  for (let d = -1; d <= WINDOW_DAYS; d++) {
    days.push(new Date(now - d * DAY_MS).toISOString().slice(0, 10))
  }
  for (let i = 0; i < days.length; i += 8) {
    const snaps = await Promise.all(days.slice(i, i + 8).map((day) =>
      db.collection('leaderboard_daily').doc(day).collection('entries').select('submittedAt').get()))
    for (const snap of snaps) {
      for (const doc of snap.docs) {
        const t = doc.get('submittedAt')
        if (t && typeof t.toMillis === 'function') add(doc.id, { ts: t.toMillis(), kind: 'dc' })
      }
    }
  }
}

async function loadSessionStarts(db, since, add) {
  const snap = await db.collection('poker_sessions')
    .where('startTime', '>=', since).select('userId', 'startTime').get()
  for (const doc of snap.docs) {
    const t = doc.get('startTime')
    const uid = doc.get('userId')
    if (uid && t && typeof t.toMillis === 'function') add(uid, { ts: t.toMillis(), kind: 'activity' })
  }
}

// uid -> epoch-ms list of every push sent or opened in the window.
async function loadPushTimes(db, since) {
  const snap = await db.collection('notification_events')
    .where('sentAt', '>=', since).select('uid', 'sentAt', 'openedAt').get()
  const out = {}
  for (const doc of snap.docs) {
    const uid = doc.get('uid')
    if (!uid) continue
    for (const f of ['sentAt', 'openedAt']) {
      const t = doc.get(f)
      if (t && typeof t.toMillis === 'function') (out[uid] ||= []).push(t.toMillis())
    }
  }
  return out
}

// One grouped HogQL query → hourly buckets per (uid, event) plus the latest
// $geoip_time_zone seen for the uid. Only distinct IDs that are known Firebase
// uids are kept (anonymous ids are dropped). Skipped when the key is absent or
// the query fails, so the cron never depends on PostHog.
async function fetchPostHog(users) {
  const empty = { used: false, signals: {}, tz: {} }
  const key = process.env.POSTHOG_PERSONAL_KEY
  const projectId = process.env.POSTHOG_PROJECT_ID
  if (!key || !projectId) return empty

  const events = POSTHOG_EVENTS.map((e) => `'${e}'`).join(',')
  const query = `
    SELECT distinct_id AS uid, event AS ev,
           toUnixTimestamp(toStartOfHour(timestamp)) AS bucket,
           count() AS c,
           argMax(properties.$geoip_time_zone, timestamp) AS tzname
    FROM events
    WHERE timestamp > now() - INTERVAL ${WINDOW_DAYS} DAY
      AND event IN (${events})
    GROUP BY uid, ev, bucket
    LIMIT 50000
  `
  let data
  try {
    const resp = await fetch(`${POSTHOG_HOST}/api/projects/${projectId}/query/`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: { kind: 'HogQLQuery', query } }),
    })
    if (!resp.ok) {
      console.error('PostHog query failed:', resp.status)
      return empty
    }
    data = await resp.json()
  } catch (err) {
    console.error('PostHog query error:', err.message)
    return empty
  }

  const signals = {}
  const latest = {} // uid -> { bucket, name }
  for (const [uid, ev, bucket, c, tzname] of data.results || []) {
    if (!users[uid]) continue
    const ts = bucket * 1000
    ;(signals[uid] ||= []).push({
      ts: ts + 15 * 60000, spanMs: HOUR_MS, kind: kindOfEvent(ev),
      n: Math.min(c, MAX_EVENTS_PER_BUCKET),
    })
    if (tzname && (!latest[uid] || bucket > latest[uid].bucket)) latest[uid] = { bucket, name: tzname }
  }
  const tz = {}
  for (const [uid, l] of Object.entries(latest)) {
    const off = tzOffsetFromIana(l.name)
    if (off != null) tz[uid] = off
  }
  return { used: true, signals, tz }
}

// Batches of 450 (Firestore caps at 500 writes per batch).
async function commitWrites(db, writes) {
  for (let i = 0; i < writes.length; i += 450) {
    const batch = db.batch()
    for (const [uid, r, backfillTz] of writes.slice(i, i + 450)) {
      batch.set(
        db.collection('users').doc(uid),
        {
          notif: {
            activeHourUtc: r.hour,
            activeHourSampleSize: r.sample,
            activeHourSource: r.source,
            sendTimeUpdatedAt: Timestamp.now(),
            ...(backfillTz != null ? { tzOffsetMinutes: backfillTz } : {}),
          },
        },
        { merge: true }
      )
    }
    await batch.commit()
  }
}
