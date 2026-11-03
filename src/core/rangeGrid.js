// Port of the pure parts of poker_friend_app/lib/services/range_grid_service.dart
// (RangeGridService, RangeGridEntry, RangeCellAggregate) and StackBucketHelper.getRangeForBB
// from lib/models/stack_bucket.dart. Persistence/SQLite parts are intentionally not ported.
//
// Public API:
//   canonicalHandClass({card1, card2} | null) -> '77'|'AKs'|'AKo'|null
//   positionGroup(position: string) -> 'EP'|'MP'|'CO'|'BTN'|'SB'|'BB'
//   stackRangeForBB(bb) -> 'short'|'belowAvg'|'average'|'deep'|'veryDeep'|'ultraDeep'|'massive'
//   derivePreflopLine(actions, heroSeat) -> { primaryAction, line, scenario }
//   heroStackBB(actions, heroSeat, bigBlind) -> number | null
//   buildEntry({...}) -> RangeGridEntry | null   (timestamp in epoch ms)
//   entryFromHand(hand, session, { userId }) -> RangeGridEntry | null
//       (mirrors RangeGridCloudBackfill._entryFromCloudHand: use for stored Firestore hands)
//   aggregateByHandClass(entries, gameType, { posGroup, stackBucket, scenario })
//       -> { [handClass]: { allIn, raise, call, fold, check, total } }
import { completenessOf } from './leakExtractor.js'
import { numOrNull } from './handUtils.js'

const RANK_ORDER = 'AKQJT98765432'

function parseCard(card) {
  const trimmed = card.trim()
  if (trimmed.length < 2) return null
  const suit = trimmed.slice(-1)
  let rank = trimmed.slice(0, -1).toUpperCase()
  if (rank === '10') rank = 'T'
  if (!RANK_ORDER.includes(rank) || rank.length !== 1) return null
  return [rank, suit]
}

export function canonicalHandClass(cards) {
  if (cards == null) return null
  const { card1, card2 } = cards
  const complete = card1 != null && card2 != null && card1 !== '' && card2 !== ''
  if (!complete) return null
  const c1 = parseCard(card1)
  const c2 = parseCard(card2)
  if (!c1 || !c2) return null
  const [rank1, suit1] = c1
  const [rank2, suit2] = c2
  if (rank1 === rank2) return `${rank1}${rank2}`
  const high = RANK_ORDER.indexOf(rank1) < RANK_ORDER.indexOf(rank2) ? rank1 : rank2
  const low = high === rank1 ? rank2 : rank1
  return `${high}${low}${suit1 === suit2 ? 's' : 'o'}`
}

export function positionGroup(position) {
  const p = position.toUpperCase()
  if (p === 'BB') return 'BB'
  if (p === 'SB') return 'SB'
  if (p === 'BTN' || p === 'BU' || p === 'BTN/SB') return 'BTN'
  if (p === 'CO') return 'CO'
  if (p.startsWith('UTG')) return 'EP'
  return 'MP'
}

export function stackRangeForBB(bb) {
  if (bb <= 15) return 'short'
  if (bb <= 30) return 'belowAvg'
  if (bb <= 60) return 'average'
  if (bb <= 80) return 'deep'
  if (bb <= 100) return 'veryDeep'
  if (bb <= 150) return 'ultraDeep'
  return 'massive'
}

export function derivePreflopLine(actions, heroSeat) {
  let raisesBeforeHero = 0
  let primary = null
  let firstLabel = ''
  let heroLastAction = null
  let heroActionCount = 0

  const isRaise = (a) => a === 'raise' || a === 'all-in'
  const pick = (n, l1, l2, l3, l4) => (n === 1 ? l1 : n === 2 ? l2 : n === 3 ? l3 : l4)

  for (const action of actions) {
    if (action.street !== 'preflop') continue
    const type = typeof action.action === 'string' ? action.action : null
    if (type == null || type === 'none') continue

    const isHero = action.player === heroSeat
    if (!isHero) {
      if (isRaise(type) || type === 'bet') {
        if (primary == null) raisesBeforeHero++
      }
      continue
    }

    heroActionCount++
    heroLastAction = type
    if (primary != null) continue

    if (isRaise(type) || type === 'bet') {
      const raiseNumber = raisesBeforeHero + 1
      if (type === 'all-in') {
        primary = 'allin'
        firstLabel = pick(raiseNumber, 'Open-shoved', 'Shoved over a raise', '3-bet shove', '4-bet+ shove')
      } else {
        primary = 'raise'
        firstLabel = pick(raiseNumber, 'Open-raised', 'Re-raised', '3-bet', '4-bet+')
      }
    } else if (type === 'call') {
      primary = 'call'
      const amt = numOrNull(action.amount)
      const stackAtAction = numOrNull(action.playerStack)
      const wasAllIn =
        amt != null && stackAtAction != null && stackAtAction > 0 && amt >= stackAtAction - 1e-9
      firstLabel = wasAllIn ? 'All-in call' : raisesBeforeHero === 0 ? 'Limped' : 'Called raise'
    } else if (type === 'check') {
      primary = 'check'
      firstLabel = 'Checked'
    } else if (type === 'fold') {
      primary = 'fold'
      firstLabel = raisesBeforeHero === 0 ? 'Folded' : 'Folded to raise'
    }
  }

  if (primary == null) return { primaryAction: 'check', line: 'No action (walk)', scenario: 'rfi' }

  const scenario = raisesBeforeHero === 0 ? 'rfi' : 'vs_raise'
  let line = firstLabel
  if (heroActionCount > 1 && heroLastAction === 'fold' && primary !== 'fold') {
    line = `${firstLabel} → folded`
  }
  return { primaryAction: primary, line, scenario }
}

export function heroStackBB(actions, heroSeat, bigBlind) {
  if (bigBlind <= 0) return null
  let fallback = null
  for (const action of actions) {
    if (action.player !== heroSeat) continue
    const stack = numOrNull(action.playerStack)
    if (stack == null || stack <= 0) continue
    if (action.street === 'preflop') return stack / bigBlind
    if (fallback == null) fallback = stack / bigBlind
  }
  return fallback
}

export function buildEntry({
  handKey, cloudHandId = null, sessionId, userId, timestamp,
  gameType, holeCards, heroPositionName, heroSeat, actions, bigBlind, potAmount,
  winnerId, choppedWinners, completeness = 'full',
}) {
  if (completeness === 'flagged') return null
  const handClass = canonicalHandClass(holeCards)
  if (handClass == null) return null
  if (heroSeat == null) return null
  const position = heroPositionName
  if (position == null || position === '') return null

  const stackBB = heroStackBB(actions, heroSeat, bigBlind)
  const { primaryAction, line, scenario } = derivePreflopLine(actions, heroSeat)
  const won =
    winnerId === heroSeat || (Array.isArray(choppedWinners) && choppedWinners.includes(heroSeat))

  return {
    handKey,
    cloudHandId,
    sessionId,
    userId,
    timestamp,
    gameType,
    handClass,
    position,
    posGroup: positionGroup(position),
    stackBB,
    stackBucket: stackBB != null ? stackRangeForBB(stackBB) : null,
    primaryAction,
    scenario,
    preflopLine: line,
    potBB: bigBlind > 0 ? potAmount / bigBlind : 0.0,
    won,
  }
}

/** Mirrors RangeGridCloudBackfill._entryFromCloudHand for a stored hand map + its session doc. */
export function entryFromHand(hand, session, { userId }) {
  const a = (hand.actions || []).map((x) => ({ ...x }))
  const heroAction = a.find((x) => x.isCurrentUser === true)
  const heroSeat = hand.heroSeatNumber ?? heroAction?.player ?? null
  const heroPos = hand.heroPositionName ?? heroAction?.playerPosition ?? null
  const holeRaw = hand.ourHoleCards
  const hole =
    holeRaw !== null && typeof holeRaw === 'object' && !Array.isArray(holeRaw)
      ? { card1: holeRaw.card1 ?? null, card2: holeRaw.card2 ?? null }
      : null
  const choppedRaw = hand.choppedWinners
  const chopped = Array.isArray(choppedRaw)
    ? choppedRaw.filter((n) => typeof n === 'number').map((n) => Math.trunc(n))
    : null
  const parsed = Date.parse(hand.endTime ?? hand.startTime ?? '')
  const ts = Number.isNaN(parsed) ? 0 : parsed
  return buildEntry({
    handKey: `${hand.sessionId}:${hand.handNumber}`,
    cloudHandId: hand.id ?? null,
    sessionId: hand.sessionId,
    userId,
    timestamp: ts,
    gameType: hand.gameType ?? 'cash',
    holeCards: hole,
    heroPositionName: heroPos,
    heroSeat,
    actions: a,
    bigBlind: numOrNull(hand.bigBlind) ?? numOrNull(session?.bigBlind) ?? 0.0,
    potAmount: numOrNull(hand.potAmount) ?? 0.0,
    winnerId: numOrNull(hand.winnerId) == null ? null : Math.trunc(hand.winnerId),
    choppedWinners: chopped,
    completeness: completenessOf(hand),
  })
}

export function aggregateByHandClass(entries, gameType, { posGroup, stackBucket, scenario } = {}) {
  const out = {}
  for (const e of entries) {
    if (e.gameType !== gameType) continue
    if (posGroup != null && e.posGroup !== posGroup) continue
    if (stackBucket != null && e.stackBucket !== stackBucket) continue
    if (scenario != null && e.scenario !== scenario) continue
    const c = (out[e.handClass] ??= { allIn: 0, raise: 0, call: 0, fold: 0, check: 0, total: 0 })
    const key = { allin: 'allIn', raise: 'raise', call: 'call', fold: 'fold', check: 'check' }[e.primaryAction]
    if (key) {
      c[key] += 1
      c.total += 1
    }
  }
  return out
}
