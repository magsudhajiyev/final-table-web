// Filtered stats recomputed from hands ("computed from N hands"). Uses the
// ported StatsCalculator and the app's exact hero-delta rules (see heroDelta).
// Items are [{ session, hand }] from useAllHands.
import * as sc from '../core/statsCalculator.js'

const norm = (a) => String(a || '').toLowerCase()

// Mirrors _fullDelta in poker_friend_app/lib/services/hand_stats_plan.dart
// (the single hero-stats write path), using the ported StatsCalculator.
// Returns null when the hand has no hero seat/position (the app skips it too).
export function heroDelta(hand) {
  const seat = hand.heroSeatNumber
  const actions = hand.actions || []
  if (seat == null || !hand.heroPositionName || !actions.length) return null
  let didPlay = false, vpip = false, pfr = false
  for (const a of actions) {
    if (a.player !== seat) continue
    const type = norm(a.action), street = norm(a.street)
    if (['call', 'bet', 'raise', 'all-in', 'check'].includes(type)) didPlay = true
    if (street === 'preflop' && ['bet', 'call', 'raise', 'all-in'].includes(type)) {
      if (!sc.isBlindAction(a)) vpip = true
      if (type === 'bet' || type === 'raise' || type === 'all-in') pfr = true
    }
  }
  const win = hand.winnerId === seat || (Array.isArray(hand.choppedWinners) && hand.choppedWinners.includes(seat))
  const cbetOpp = sc.hadCbetOpportunity(actions, seat)
  const stealOpp = sc.hadStealOpportunity(actions, seat)
  const crOpp = sc.hadCheckRaiseFlopOpportunity(actions, seat)
  return {
    walk: sc.isWalkHand(actions) && sc.isBigBlind(actions, seat),
    played: didPlay, vpip, pfr,
    threeBet: didPlay && sc.didPlayerThreeBet(actions, seat),
    threeBetOpp: sc.hadThreeBetOpportunity(actions, seat),
    fold3: sc.didFoldTo3Bet(actions, seat),
    facing3: sc.facedThreeBet(actions, seat),
    cbet: cbetOpp && sc.didCbet(actions, seat), cbetOpp,
    steal: stealOpp && sc.didSteal(actions, seat), stealOpp,
    cr: crOpp && sc.didCheckRaiseFlop(actions, seat), crOpp,
    won: win && didPlay,
  }
}

const toDay = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : '')

export function filterItems(items, { from, to, gameType = 'all' } = {}) {
  return items.filter(({ session }) => {
    if (gameType === 'cash' && !session.isCash) return false
    if (gameType === 'tournament' && session.isCash) return false
    const day = toDay(session.start)
    if (from && (!day || day < from)) return false
    if (to && (!day || day > to)) return false
    return true
  })
}

const pct = (a, b) => (b > 0 ? Math.min(100, Math.max(0, (a / b) * 100)) : null)

export function computeFromHands(items) {
  const c = { hands: 0, walks: 0, played: 0, vpip: 0, pfr: 0, threeBet: 0, threeBetOpp: 0, facing3: 0, fold3: 0, cbet: 0, cbetOpp: 0, steal: 0, stealOpp: 0, cr: 0, crOpp: 0, won: 0 }
  const add = (k, v) => { if (v) c[k]++ }
  for (const { hand } of items) {
    const d = heroDelta(hand)
    if (!d) continue
    c.hands++
    for (const k of ['walk', 'played', 'vpip', 'pfr', 'threeBet', 'threeBetOpp', 'fold3', 'facing3', 'cbet', 'cbetOpp', 'steal', 'stealOpp', 'cr', 'crOpp', 'won']) add(k === 'walk' ? 'walks' : k, d[k])
  }
  const eligible = c.hands - c.walks
  return {
    hands: c.hands,
    vpip: pct(c.vpip, eligible), pfr: pct(c.pfr, eligible),
    threeBet: pct(c.threeBet, c.threeBetOpp), fold3bet: pct(c.fold3, c.facing3),
    cbet: pct(c.cbet, c.cbetOpp), steal: pct(c.steal, c.stealOpp), checkRaise: pct(c.cr, c.crOpp),
    winRate: pct(c.won, c.played),
  }
}
