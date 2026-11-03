// user_stats/{uid} -> display percentages, using the app's denominators:
// VPIP/PFR use totalHands - walksCount (NEVER handsPlayed).
const pct = (n, d) => (d > 0 ? (n / d) * 100 : null)

export function quickStats(s) {
  if (!s) return null
  const eligible = (s.totalHands || 0) - (s.walksCount || 0)
  return {
    totalHands: s.totalHands || 0,
    vpip: pct(s.vpipCount || 0, eligible),
    pfr: pct(s.pfrCount || 0, eligible),
    threeBet: pct(s.threeBetCount || 0, s.threeBetOpportunity || 0),
    cbet: pct(s.cbetCount || 0, s.cbetOpportunity || 0),
    winRate: pct(s.wonHands || 0, s.handsPlayed || 0),
    sessions: s.totalSessions || 0,
  }
}
