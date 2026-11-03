// Statistics screen model. Mirrors UserStats (percent getters), the position
// breakdowns, and StatisticsScreen._computeSessionFinancials.
const clampPct = (n, d) => (d > 0 ? Math.min(100, Math.max(0, (n / d) * 100)) : null)
const n = (v) => (typeof v === 'number' && isFinite(v) ? v : 0)

// Headline stats from user_stats counters. value null = N/A (no opportunities).
export function headlineStats(s) {
  if (!s) return null
  const eligible = n(s.totalHands) - n(s.walksCount)
  return {
    totalHands: n(s.totalHands),
    handsPlayed: n(s.handsPlayed),
    vpip: clampPct(n(s.vpipCount), eligible),
    pfr: clampPct(n(s.pfrCount), eligible),
    threeBet: clampPct(n(s.threeBetCount), n(s.threeBetOpportunity)),
    fold3bet: clampPct(n(s.fold3betCount), n(s.facing3BetCount)),
    cbet: clampPct(n(s.cbetCount), n(s.cbetOpportunity)),
    steal: clampPct(n(s.stealCount), n(s.stealOpportunity)),
    checkRaise: clampPct(n(s.checkRaiseFlopCount), n(s.checkRaiseFlopOpportunity)),
    winRate: clampPct(n(s.wonHands), n(s.handsPlayed)) ?? 0,
    totalSessions: n(s.totalSessions),
    totalPlayTimeMinutes: n(s.totalPlayTimeMinutes),
  }
}

const POS_ORDER = ['UTG', 'UTG+1', 'UTG+2', 'MP', 'MP+1', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB']

// Per-position VPIP / PFR / 3-bet from the positionX maps (denominator =
// hands dealt in that position).
export function positionBreakdown(s) {
  if (!s) return []
  const dealt = s.positionHandsPlayed || {}
  const keys = Object.keys(dealt).filter((k) => n(dealt[k]) > 0)
  keys.sort((a, b) => {
    const ia = POS_ORDER.indexOf(a), ib = POS_ORDER.indexOf(b)
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b)
  })
  return keys.map((pos) => ({
    pos,
    hands: n(dealt[pos]),
    vpip: clampPct(n((s.positionVpipCount || {})[pos]), n(dealt[pos])),
    pfr: clampPct(n((s.positionPfrCount || {})[pos]), n(dealt[pos])),
    threeBet: clampPct(n((s.positionThreeBetCount || {})[pos]), n(dealt[pos])),
  }))
}

// session_results -> General / Cash / Tournament. Records without
// buyInAmount are skipped (old data). Hourly needs >= 60 tracked minutes.
export function financials(results) {
  const g = { sessions: 0, buyIn: 0, cashOut: 0, net: 0, minutes: 0, hourly: null }
  const c = { ...g }
  const t = { ...g, itm: null, avgFinish: null, bestFinish: null, roi: null, finalTables: 0, avgBuyIn: null, avgFieldSize: null }
  let itm = 0, finishSum = 0, finishCnt = 0, fieldSum = 0, fieldCnt = 0
  for (const r of results || []) {
    if (r.buyInAmount == null) continue
    const buyIn = n(r.buyInAmount), amount = n(r.amount), mins = n(r.durationMinutes)
    g.sessions++; g.buyIn += buyIn; g.net += amount; g.minutes += mins
    if ((r.gameType || 'cash') === 'cash') {
      c.sessions++; c.buyIn += buyIn; c.net += amount; c.cashOut += buyIn + amount; c.minutes += mins
    } else {
      t.sessions++; t.buyIn += buyIn; t.net += amount; t.minutes += mins
      const prize = n(r.prizeWon)
      t.cashOut += prize
      if (prize > 0) itm++
      const place = n(r.finishedPlace)
      if (place > 0) {
        finishSum += place; finishCnt++
        if (t.bestFinish == null || place < t.bestFinish) t.bestFinish = place
        if (place <= 9) t.finalTables++
      }
      const field = n(r.fieldSize)
      if (field > 0) { fieldSum += field; fieldCnt++ }
    }
  }
  g.cashOut = g.buyIn + g.net
  if (t.sessions > 0) {
    t.itm = (itm / t.sessions) * 100
    t.avgBuyIn = t.buyIn / t.sessions
    if (t.buyIn > 0) t.roi = ((t.cashOut - t.buyIn) / t.buyIn) * 100
  }
  if (finishCnt) t.avgFinish = finishSum / finishCnt
  if (fieldCnt) t.avgFieldSize = fieldSum / fieldCnt
  for (const x of [g, c, t]) if (x.minutes >= 60) x.hourly = x.net / (x.minutes / 60)
  return { general: g, cash: c, tournament: t }
}
