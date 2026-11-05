// Pure send-time scoring for api/cron-send-times.js (no firebase, no I/O).
//
// Goal: find the hour at which a user is most likely to CONVERT (play the Daily
// Challenge), not merely to open the app. Signals are weighted by intent,
// decayed by age, smoothed into neighbouring hours (circular) and scored in
// the user's LOCAL hour; the winner is converted back to a UTC hour because
// that is what the scheduleEngagement CF stores/consumes (notif.activeHourUtc).

export const WEIGHTS = { dc: 3, activity: 2, open: 1 }
export const HALF_LIFE_DAYS = 14
export const WINDOW_DAYS = 30
export const MIN_SAMPLE = 5
export const PUSH_ECHO_MS = 30 * 60 * 1000
export const DEFAULT_LOCAL_HOUR = 20 // scheduler sends 1h before → 19:00 local
const KERNEL = [1, 0.5, 0.2] // weight at distance 0, 1, 2 hours
const DAY_MS = 86400000

const mod = (n, m) => ((n % m) + m) % m

export function hasTz(tz) {
  return typeof tz === 'number' && Number.isFinite(tz) && Math.abs(tz) <= 14 * 60
}

// Local hour (0-23) of an epoch-ms instant at a UTC offset in minutes.
export function localHourOf(ms, tz = 0) {
  return mod(Math.floor((ms / 60000 + tz) / 60), 24)
}

// UTC hour U such that localHourOf(U:00, tz) === localHour, i.e. what the
// scheduler's floor((U*60+tz)/60) reads back. Ceil (not floor) is required for
// half-hour zones: +330 -> local 20 is UTC 15 (20:30 local), not 14 (19:30).
export function utcHourOfLocal(localHour, tz = 0) {
  return mod(Math.ceil((localHour * 60 - tz) / 60), 24)
}

// Quiet hours as the scheduler reads them (default 22-08, start === end means
// none). The push goes out at (active hour - 1), so that hour must be awake.
export function inQuietHours(localHour, start = 22, end = 8) {
  if (start === end) return false
  return start < end ? localHour >= start && localHour < end : localHour >= start || localHour < end
}

const numOr = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d)

// Drop 'open' signals that fall in the 30 minutes after a push was sent or
// opened, so the system does not learn from its own nudges. Each signal may
// span a bucket (spanMs); it is dropped when that span overlaps an echo window.
export function dropPushEchoes(signals, pushTimesMs) {
  if (!pushTimesMs.length) return signals
  return signals.filter((s) => {
    if (s.kind !== 'open') return true
    const start = s.ts
    const end = s.ts + (s.spanMs || 0)
    return !pushTimesMs.some((p) => start <= p + PUSH_ECHO_MS && end >= p)
  })
}

// Recency-weighted, circularly smoothed 24-bucket histogram in LOCAL hours.
// sample = number of qualifying events inside the window (before weighting).
export function scoreHours(signals, { now, tz = 0 }) {
  const raw = new Array(24).fill(0)
  let sample = 0
  for (const s of signals) {
    const ageDays = (now - s.ts) / DAY_MS
    if (!(s.kind in WEIGHTS) || ageDays < -1 || ageDays > WINDOW_DAYS) continue
    const n = s.n || 1
    sample += n
    raw[localHourOf(s.ts, tz)] += WEIGHTS[s.kind] * n * Math.pow(0.5, Math.max(ageDays, 0) / HALF_LIFE_DAYS)
  }
  const scores = raw.map((_, h) => {
    let v = 0
    for (let d = 0; d < KERNEL.length; d++) {
      v += KERNEL[d] * raw[mod(h + d, 24)]
      if (d) v += KERNEL[d] * raw[mod(h - d, 24)]
    }
    return v
  })
  return { scores, sample }
}

// Best-scoring local hour whose send hour (hour - 1) is outside quiet hours;
// ties go to the hour nearest the unconstrained best. Falls back to the
// unconstrained best when every hour is excluded.
function argmax(scores, allowed) {
  let top = 0
  for (let h = 1; h < 24; h++) if (scores[h] > scores[top]) top = h
  if (!allowed) return top
  const dist = (h) => Math.min(mod(h - top, 24), mod(top - h, 24))
  let best = -1
  for (let h = 0; h < 24; h++) {
    if (!allowed(h)) continue
    if (best < 0 || scores[h] > scores[best] || (scores[h] === scores[best] && dist(h) < dist(best))) best = h
  }
  return best < 0 ? top : best
}

const defaultScores = () => Array.from({ length: 24 }, (_, h) => -Math.min(mod(h - DEFAULT_LOCAL_HOUR, 24), mod(DEFAULT_LOCAL_HOUR - h, 24)))

// Resolution order: scored (sample >= MIN_SAMPLE) → 20:00 local default when
// the timezone is known → hour of lastActiveAt → null (nothing to write).
export function resolveSendTime({ signals, pushTimesMs = [], tz = null, lastActiveMs = null, now, quiet = {} }) {
  const known = hasTz(tz)
  const offset = known ? tz : 0
  const { scores, sample } = scoreHours(dropPushEchoes(signals, pushTimesMs), { now, tz: offset })
  const qs = numOr(quiet.start, 22)
  const qe = numOr(quiet.end, 8)
  const awake = known ? (h) => !inQuietHours(mod(h - 1, 24), qs, qe) : undefined
  if (sample >= MIN_SAMPLE) {
    return { hour: utcHourOfLocal(argmax(scores, awake), offset), sample, source: 'scored' }
  }
  if (known) {
    return { hour: utcHourOfLocal(argmax(defaultScores(), awake), tz), sample, source: 'default' }
  }
  if (lastActiveMs != null) {
    return { hour: new Date(lastActiveMs).getUTCHours(), sample: 1, source: 'lastActiveAt' }
  }
  return null
}

// IANA zone name (PostHog $geoip_time_zone, e.g. "Europe/Berlin") → current
// UTC offset in minutes, or null when unrecognised.
export function tzOffsetFromIana(name, now = Date.now()) {
  if (typeof name !== 'string' || !name) return null
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: name, hourCycle: 'h23', year: 'numeric', month: '2-digit',
      day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(new Date(now))
    const g = (t) => Number(parts.find((p) => p.type === t).value)
    const asUtc = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second'))
    return Math.round((asUtc - Math.floor(now / 1000) * 1000) / 60000)
  } catch {
    return null
  }
}

// PostHog event name → signal kind.
export function kindOfEvent(event) {
  if (event === 'daily_challenge_completed') return 'dc'
  if (event === 'hand_logged' || event === 'session_ended') return 'activity'
  return 'open'
}
