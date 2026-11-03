// Pure logic for the background all-hands loader (IO is injected so it is
// testable). Filters mirror the app's Leak Detector:
//  sessions (LeakReportService): skip isTutorial, isIndividualSession, 0 hands
//  hands (LeakExtractor.extract): skip scouted, non-'full' completeness,
//  missing heroSeatNumber, empty actions.
import { completenessOf, isAnalyzable } from './handLogic.js'

const DAY_MS = 24 * 60 * 60 * 1000

export function isEligibleSession(s) {
  if (s.isTutorial === true || s.isIndividualSession === true) return false
  return Number(s.totalHands ?? 0) > 0
}

// Hands that feed stats / leaks / range / export.
export function isAnalyzableHand(h) {
  if (h.isScouted === true) return false
  if (!isAnalyzable(completenessOf(h))) return false
  if (h.heroSeatNumber == null) return false
  return Array.isArray(h.actions) && h.actions.length > 0
}

const ms = (d) => (d instanceof Date ? d.getTime() : d == null ? '' : new Date(d).getTime())

// Changes whenever the session gains hands or ends.
export function sessionCacheKey(s) {
  return [s.id, s.totalHands ?? '', s.handsLogged ?? '', ms(s.end ?? s.endTime)].join('|')
}

export function storeKey(uid, sessionId) { return `${uid}:${sessionId}` }

// Live sessions and anything that started/ended in the last 24h are always
// refetched, whatever the key says.
export function needsRefetch(entry, s, now = new Date()) {
  if (!entry || entry.key !== sessionCacheKey(s)) return true
  if (s.isLive === true) return true
  const end = s.end ?? (s.endTime ? new Date(s.endTime) : null)
  const last = end || s.start
  if (!last) return true
  return now.getTime() - last.getTime() < DAY_MS
}

export function newestFirst(sessions) {
  return [...sessions].sort((a, b) => (b.start?.getTime() ?? 0) - (a.start?.getTime() ?? 0))
}

export function chunk(list, n) {
  const out = []
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n))
  return out
}

// io: { getCached(sessionId), putCached(sessionId, entry), fetchHands(sessionId) }
// onProgress({ loadedSessions, totalSessions, hands, done }) after every batch;
// `hands` is the cumulative [{ sessionId, session, hand }] list, newest session first.
export async function loadAllHands({ sessions, io, onProgress, batchSize = 5, now = new Date(), isCancelled = () => false }) {
  const list = newestFirst(sessions.filter(isEligibleSession))
  const acc = new Map()
  let loaded = 0
  const emit = (done) => {
    const hands = list.flatMap((s) => (acc.get(s.id) || []).map((hand) => ({ sessionId: s.id, session: s, hand })))
    onProgress && onProgress({ loadedSessions: loaded, totalSessions: list.length, hands, done })
  }
  emit(list.length === 0)
  for (const batch of chunk(list, Math.min(6, Math.max(4, batchSize)))) {
    if (isCancelled()) return
    await Promise.all(batch.map(async (s) => {
      let entry = null
      try { entry = await io.getCached(s.id) } catch { /* cache is best-effort */ }
      let hands
      if (needsRefetch(entry, s, now)) {
        hands = await io.fetchHands(s.id)
        try { await io.putCached(s.id, { key: sessionCacheKey(s), hands, savedAt: now.getTime() }) } catch { /* ignore */ }
      } else hands = entry.hands
      acc.set(s.id, hands.filter(isAnalyzableHand))
      loaded += 1
    }))
    emit(loaded >= list.length)
  }
}
