// Pure logic for api/admin-push.js (no firebase, no I/O): input validation,
// audience/consent selection and the documents written per recipient.

export const TITLE_MAX = 65
export const BODY_MAX = 240
export const MAX_RECIPIENTS = 2000 // one Vercel invocation; see admin-push.js
export const CATEGORIES = ['service', 'promotional']
export const AUDIENCES = ['all', 'selected', 'active7', 'active30', 'lapsed14']
export const MAX_SELECTED = 100
export const SEARCH_LIMIT = 20
export const DAY_MS = 86400000

// ONLY actions that already-released app builds handle in
// _handleNotificationNavigation (lib/main.dart). The other handled actions
// (view_event, view_club, spectate_event) need a clubId/eventId a broadcast
// cannot know, and view_club_requests is admin-only, so none are offered.
//  - open_app: no navigation case matches, the tap just opens the app.
//    Opens are NOT stamped (the app only stamps notificationEventId for
//    daily_challenge), so open/convert stay 0 for this action.
//  - daily_challenge: opens the Daily Challenge and stamps the open.
export const TAP_ACTIONS = {
  open_app: { label: 'Open the app', tracked: false },
  daily_challenge: { label: 'Open the Daily Challenge', tracked: true },
}

// Strip control chars and angle brackets (no HTML ever reaches a push), then
// collapse whitespace.
export function clean(text) {
  return String(text ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function validImageUrl(raw) {
  if (!raw) return null
  try {
    const u = new URL(String(raw).trim())
    if (u.protocol !== 'https:' || u.username || u.password || u.href.length > 500) return false
    return u.href
  } catch {
    return false
  }
}

export function normalizeLocale(raw) {
  const s = String(raw ?? '').toLowerCase().split(/[-_]/)[0]
  return /^[a-z]{2,3}$/.test(s) ? s : null
}

// -> { ok: true, value } | { ok: false, error }
export function validateContent(input) {
  const title = clean(input?.title)
  const body = clean(input?.body)
  if (!title || title.length > TITLE_MAX) return { ok: false, error: `title must be 1-${TITLE_MAX} characters` }
  if (!body || body.length > BODY_MAX) return { ok: false, error: `body must be 1-${BODY_MAX} characters` }
  if (!CATEGORIES.includes(input?.category)) return { ok: false, error: 'invalid category' }
  if (!AUDIENCES.includes(input?.audience)) return { ok: false, error: 'invalid audience' }
  const tapAction = input?.tapAction
  if (!Object.prototype.hasOwnProperty.call(TAP_ACTIONS, tapAction)) return { ok: false, error: 'invalid tap action' }
  const imageUrl = validImageUrl(input?.imageUrl)
  if (imageUrl === false) return { ok: false, error: 'image must be a valid https URL' }
  let uids
  if (input.audience === 'selected') {
    uids = parseUids(input?.uids)
    if (typeof uids === 'string') return { ok: false, error: uids }
  }
  let locale = null
  if (input?.locale && input.audience !== 'selected') {
    locale = normalizeLocale(input.locale)
    if (!locale) return { ok: false, error: 'invalid language' }
  }
  return {
    ok: true,
    value: { title, body, category: input.category, audience: input.audience, tapAction, imageUrl, locale, ...(uids ? { uids } : {}) },
  }
}

// -> deduped uid[] | error string
function parseUids(raw) {
  if (!Array.isArray(raw)) return 'uids must be an array'
  if (!raw.every((x) => typeof x === 'string' && x.length >= 1 && x.length <= 128)) return 'invalid uids'
  const uids = [...new Set(raw)]
  if (uids.length === 0) return 'pick at least one user'
  if (uids.length > MAX_SELECTED) return `at most ${MAX_SELECTED} users can be selected`
  return uids
}

function inAudience(audience, lastActiveMs, now) {
  if (lastActiveMs == null) return false
  const ageDays = (now - lastActiveMs) / DAY_MS
  if (audience === 'all') return true
  if (audience === 'active7') return ageDays <= 7
  if (audience === 'active30') return ageDays <= 30
  return ageDays >= 14 // lapsed14
}

// users: [{ uid, lastActiveMs, notif, hasToken }]
// -> { recipients: uid[], preview: counts }. 'all' also includes users with no
// lastActiveAt (never recorded a heartbeat) since they are still reachable.
export function selectRecipients(users, { category, audience, locale, now, uids }) {
  const picked = audience === 'selected' ? new Set(uids || []) : null
  const ex = { master_off: 0, no_offers_opt_in: 0, no_locale: 0, locale_mismatch: 0, no_fcm_token: 0 }
  let audienceMatched = 0
  let consented = 0
  const recipients = []
  for (const u of users) {
    const matches = picked ? picked.has(u.uid) : audience === 'all' ? true : inAudience(audience, u.lastActiveMs, now)
    if (!matches) continue
    audienceMatched++
    const notif = u.notif || {}
    if (notif.master === false) { ex.master_off++; continue }
    if (category === 'promotional' && notif.offers !== true) { ex.no_offers_opt_in++; continue }
    if (locale && normalizeLocale(notif.locale) !== locale) {
      if (notif.locale) ex.locale_mismatch++
      else ex.no_locale++
      continue
    }
    consented++
    if (!u.hasToken) { ex.no_fcm_token++; continue }
    recipients.push(u.uid)
  }
  return {
    recipients,
    preview: {
      totalUsers: users.length,
      audienceMatched,
      eligible: consented,
      recipients: recipients.length,
      excluded: ex,
      outsideAudienceOrLanguage: users.length - audienceMatched,
    },
  }
}

const norm = (x) => String(x ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

// Admin user lookup for hand-picking recipients. users: [{ uid, displayName,
// username, email, lastActiveMs, notif, hasToken }]. Exposes only the two
// consent flags, not the whole notif map.
export function searchUsers(users, query, limit = SEARCH_LIMIT) {
  const q = norm(query).trim()
  if (q.replace(/^@/, '').length < 2) return []
  const words = q.split(/\s+/).map((w) => w.replace(/^@/, '')).filter(Boolean)
  const hits = users.filter((u) => {
    const hay = `${norm(u.displayName)} ${norm(u.username)} ${norm(u.email)}`
    return words.every((w) => hay.includes(w))
  })
  const starts = (u) => (norm(u.displayName).startsWith(q.replace(/^@/, '')) ? 0 : 1)
  hits.sort((a, b) => starts(a) - starts(b) || (b.lastActiveMs ?? -1) - (a.lastActiveMs ?? -1))
  return hits.slice(0, limit).map((u) => ({
    uid: u.uid,
    displayName: u.displayName ?? null,
    username: u.username ?? null,
    email: u.email ?? null,
    lastActiveMs: u.lastActiveMs ?? null,
    hasToken: !!u.hasToken,
    master: (u.notif || {}).master !== false,
    offers: (u.notif || {}).offers === true,
  }))
}

// Relative tolerance for "count changed materially" between preview and send.
export function countChangedMaterially(confirmCount, actual) {
  return Math.abs(actual - confirmCount) > Math.max(1, Math.ceil(confirmCount * 0.02))
}

export function dayKeyFor(nowMs, tzMinutes) {
  const tz = Number.isFinite(tzMinutes) ? tzMinutes : 0
  return new Date(nowMs + tz * 60000).toISOString().slice(0, 10)
}

// Deterministic ids make a retried write an update, which does not re-fire the
// onDocumentCreated sendPushNotification trigger (no double delivery).
export function recipientDocIds(campaignId, uid) {
  return `${campaignId}_${uid}`
}

// Shapes mirror what scheduleEngagement writes so sendPushNotification
// delivers them and tap tracking works. Timestamps are filled by the caller.
export function buildEventDoc({ uid, campaignId, dayKey }) {
  return {
    uid, type: 'admin_campaign', coach: 'neutral', variantId: 0,
    source: 'admin', campaignId, dayKey,
  }
}

export function buildNotificationDoc({ uid, content, campaignId, eventId }) {
  return {
    userId: uid,
    title: content.title,
    body: content.body,
    type: 'admin_campaign',
    ...(content.imageUrl ? { imageUrl: content.imageUrl } : {}),
    data: {
      action: content.tapAction,
      type: 'admin_campaign',
      notificationEventId: eventId,
      campaignId,
    },
  }
}
