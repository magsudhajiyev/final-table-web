// Pure session logic. Mirrors FirebaseService.getAllSessions (merge owned +
// participated, hide live sessions the user did not play), the tier cutoff,
// and session_history_screen's P/L rules.
import { toDate } from '../time.js'

function isAfter(d, cutoff) { return d.getTime() > cutoff.getTime() }

// rows: [{ id, ...data }] from both queries (duplicates allowed).
export function mergeSessions({ owned = [], participated = [] }, uid) {
  const byId = new Map()
  for (const s of owned) {
    const parts = Array.isArray(s.participantIds) ? s.participantIds : []
    if (!s.isLive || parts.includes(uid)) byId.set(s.id, s)
  }
  for (const s of participated) byId.set(s.id, s)
  return [...byId.values()]
}

// Tutorial (first-run tour) sessions are excluded from stats and not useful here.
export function normalizeSession(raw) {
  const start = toDate(raw.startTime)
  const end = toDate(raw.endTime)
  const isCash = (raw.gameType || 'cash').toLowerCase() !== 'tournament'
  return {
    ...raw,
    start,
    end,
    isCash,
    durationMin: start && end ? Math.max(0, Math.round((end - start) / 60000)) : null,
    net: sessionNet(raw, isCash),
  }
}

// Tournament: chips are NOT money, so P/L only when prizeWon was recorded.
// Cash: final stack - total buy-in, only when a buy-in exists.
export function sessionNet(s, isCash) {
  const buyIn = Number(s.totalBuyIn ?? s.buyInAmount ?? 0) || 0
  if (!isCash) {
    return s.prizeWon != null ? Number(s.prizeWon) - buyIn : null
  }
  const stack = s.currentStack ?? s.finalStack
  return buyIn > 0 && stack != null ? Number(stack) - buyIn : null
}

export function prepareSessions(sets, uid, cutoff) {
  const list = mergeSessions(sets, uid)
    .filter((s) => s.isTutorial !== true)
    .map(normalizeSession)
    .filter((s) => !cutoff || !s.start || isAfter(s.start, cutoff))
  list.sort((a, b) => {
    if (!a.start && !b.start) return 0
    if (!a.start) return 1
    if (!b.start) return -1
    return b.start - a.start
  })
  return list
}

export function splitByGameType(sessions) {
  return {
    cash: sessions.filter((s) => s.isCash),
    tournament: sessions.filter((s) => !s.isCash),
  }
}
