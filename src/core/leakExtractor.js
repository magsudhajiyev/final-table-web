// Port of poker_friend_app/lib/services/leak_extractor.dart (LeakExtractor)
// plus the HandCompleteness parsing from lib/models/hand_completeness.dart.
// Public API:
//   extract(hand, { ref }) -> LeakHandFacts | null   (shape = golden `leakFacts`)
//   completenessOf(hand) -> 'fold_tick'|'preflop'|'flagged'|'reconstructed'|'full'
//   isAnalyzable(completeness) -> boolean
// flopTexture / flopStrength are the enum names ('wet', 'strong', ...) or null.
import * as stats from './statsCalculator.js'
import { classifyFlop } from './boardTexture.js'
import { classify as classifyStrength } from './flopStrength.js'
import { numOrNull } from './handUtils.js'

const COMPLETENESS = ['fold_tick', 'preflop', 'flagged', 'reconstructed', 'full']

/** Null / unknown / non-string -> 'full' (legacy documents). */
export function completenessOf(hand) {
  const v = hand == null ? undefined : hand.completeness
  return typeof v === 'string' && COMPLETENESS.includes(v) ? v : 'full'
}

export function isAnalyzable(completeness) {
  return completeness === 'full'
}

const STEAL_SEATS = new Set(['CO', 'BTN', 'SB'])
const street = (a) => (typeof a.street === 'string' ? a.street : 'preflop')
const typeOf = (a) => (typeof a.action === 'string' ? a.action : '')

/** Mirrors LeakExtractor._positionGroup (null/empty -> null). */
export function positionGroupOrNull(position) {
  if (position == null || position === '') return null
  const p = position.toUpperCase()
  if (p === 'BB') return 'BB'
  if (p === 'SB') return 'SB'
  if (p === 'BTN' || p === 'BU' || p === 'BTN/SB') return 'BTN'
  if (p === 'CO') return 'CO'
  if (p.startsWith('UTG')) return 'EP'
  return 'MP'
}

function heroWon(hand, heroSeat) {
  if (hand.winnerId === heroSeat) return true
  const chopped = hand.choppedWinners
  return Array.isArray(chopped) && chopped.includes(heroSeat)
}

function heroInvested(actions, heroSeat) {
  let invested = 0
  let curStreet = 'preflop'
  let currentBet = 0
  let heroStreetBet = 0
  for (const a of actions) {
    const s = street(a)
    if (s !== curStreet) {
      curStreet = s
      currentBet = 0
      heroStreetBet = 0
    }
    const type = typeOf(a)
    const amt = numOrNull(a.amount)
    const isHero = a.player === heroSeat
    if (stats.isBlindAction(a)) {
      if (amt == null) continue
      if (isHero) {
        invested += amt
        heroStreetBet += amt
      }
      if (amt > currentBet) currentBet = amt
    } else if (type === 'call') {
      if (isHero && amt != null) {
        invested += amt
        heroStreetBet += amt
      }
    } else if (type === 'bet') {
      if (amt == null) continue
      if (isHero) {
        const delta = amt - heroStreetBet
        if (delta > 0) invested += delta
        heroStreetBet = amt
      }
      if (amt > currentBet) currentBet = amt
    } else if (stats.isRaiseAction(type)) {
      if (amt == null) continue
      const newTotal = curStreet === 'preflop' ? amt : currentBet + amt
      if (isHero) {
        const delta = newTotal - heroStreetBet
        if (delta > 0) invested += delta
        heroStreetBet = newTotal
      }
      if (newTotal > currentBet) currentBet = newTotal
    }
  }
  return invested
}

function netBB(hand, actions, heroSeat) {
  const bigBlind = numOrNull(hand.bigBlind)
  if (bigBlind == null || bigBlind <= 0) return null
  const invested = heroInvested(actions, heroSeat)
  let winnings = 0
  if (heroWon(hand, heroSeat)) {
    const pot = numOrNull(hand.potAmount) ?? 0
    if (hand.isChoppedPot === true) {
      const shares = hand.individualShares
      const share =
        shares !== null && typeof shares === 'object' && !Array.isArray(shares)
          ? numOrNull(shares[`${heroSeat}`])
          : null
      const perWinner = numOrNull(hand.sharePerWinner)
      const winners = hand.choppedWinners
      winnings =
        share ??
        perWinner ??
        (Array.isArray(winners) && winners.length > 0 ? pot / winners.length : pot)
    } else {
      winnings = pot
    }
  }
  return (winnings - invested) / bigBlind
}

function stackBB(hand, actions, heroSeat) {
  const bigBlind = numOrNull(hand.bigBlind)
  if (bigBlind == null || bigBlind <= 0) return null
  for (const a of actions) {
    if (a.player !== heroSeat) continue
    const stack = numOrNull(a.playerStack)
    if (stack != null && stack > 0) return stack / bigBlind
  }
  return null
}

function heroVpip(actions, heroSeat) {
  for (const a of actions) {
    if (street(a) !== 'preflop') break
    if (a.player !== heroSeat) continue
    if (stats.isBlindAction(a)) continue
    const type = typeOf(a)
    if (type === 'call' || stats.isBetAction(type) || stats.isRaiseAction(type)) return true
  }
  return false
}

function openerPosGroup(actions, heroSeat) {
  for (const a of actions) {
    if (street(a) !== 'preflop') break
    if (stats.isBlindAction(a)) continue
    if (stats.isRaiseAction(typeOf(a)) && a.player !== heroSeat) {
      return positionGroupOrNull(typeof a.playerPosition === 'string' ? a.playerPosition : null)
    }
  }
  return null
}

function openedPot(actions, heroSeat) {
  for (const a of actions) {
    if (street(a) !== 'preflop') break
    if (stats.isBlindAction(a)) continue
    if (stats.isRaiseAction(typeOf(a))) return a.player === heroSeat
  }
  return false
}

function limpFacts(actions, heroSeat) {
  let raiseSeen = false
  let limped = false
  let facedRaise = false
  for (const a of actions) {
    if (street(a) !== 'preflop') break
    if (stats.isBlindAction(a)) continue
    const type = typeOf(a)
    const isHero = a.player === heroSeat
    if (!limped) {
      if (isHero && type === 'call' && !raiseSeen) {
        limped = true
        continue
      }
      if (isHero && type !== 'call') {
        if (stats.isRaiseAction(type) || type === 'fold') return [false, false, false]
      }
      if (stats.isRaiseAction(type)) raiseSeen = true
    } else {
      if (stats.isRaiseAction(type) && !isHero) facedRaise = true
      else if (facedRaise && isHero) return [true, true, type === 'fold']
    }
  }
  return [limped, facedRaise, false]
}

function bbStealFacts(actions, heroSeat) {
  if (stats.findBigBlindSeat(actions) !== heroSeat) return [false, false]
  let raiseCount = 0
  let raiserPos = null
  for (const a of actions) {
    if (street(a) !== 'preflop') break
    if (stats.isBlindAction(a)) continue
    const type = typeOf(a)
    const isHero = a.player === heroSeat
    if (stats.isRaiseAction(type)) {
      raiseCount++
      if (raiseCount > 1) return [false, false]
      if (isHero) return [false, false]
      raiserPos = typeof a.playerPosition === 'string' ? a.playerPosition : null
    } else if (isHero && raiseCount === 1) {
      if (raiserPos == null || !STEAL_SEATS.has(raiserPos)) return [false, false]
      return [true, type === 'fold']
    }
  }
  return [false, false]
}

function facingResponse(actions, heroSeat, st) {
  let betOutstanding = false
  for (const a of actions) {
    if ((typeof a.street === 'string' ? a.street : null) !== st) continue
    const type = typeOf(a)
    const isHero = a.player === heroSeat
    if (isHero && betOutstanding) {
      if (type === 'fold') return 'fold'
      if (type === 'call') return 'call'
      if (stats.isRaiseAction(type) || stats.isBetAction(type)) return 'raise'
      return null
    }
    if (stats.isBetAction(type) || stats.isRaiseAction(type)) {
      if (!isHero) betOutstanding = true
    }
  }
  return null
}

export function extract(hand, { ref = null } = {}) {
  if (hand.isScouted === true) return null
  if (!isAnalyzable(completenessOf(hand))) return null
  const heroSeat = hand.heroSeatNumber
  if (heroSeat == null) return null
  const actionsRaw = hand.actions
  if (!Array.isArray(actionsRaw) || actionsRaw.length === 0) return null
  const actions = actionsRaw
    .filter((a) => a !== null && typeof a === 'object' && !Array.isArray(a))
    .map((a) => ({ ...a }))

  const isWalk = stats.isWalkHand(actions)

  const opened = openedPot(actions, heroSeat)
  const faced3 = opened && stats.facedThreeBet(actions, heroSeat)
  const foldedTo3 = faced3 && stats.didFoldTo3Bet(actions, heroSeat)
  const limp = limpFacts(actions, heroSeat)
  const bb = bbStealFacts(actions, heroSeat)

  const heroFoldedPreflop = stats.playerFoldedPreflop(actions, heroSeat)
  const board = hand.boardCards
  const flopCards =
    board !== null && typeof board === 'object' && !Array.isArray(board) && Array.isArray(board.flop)
      ? board.flop
      : null
  const flopDealt = flopCards != null && flopCards.length > 0
  const sawFlop = !heroFoldedPreflop && flopDealt
  const texture = flopDealt ? classifyFlop(flopCards) : null

  const heroFolded = actions.some((a) => a.player === heroSeat && a.action === 'fold')
  const reachedShowdown = hand.reachedShowdown === true
  const wentToShowdown = sawFlop && reachedShowdown && !heroFolded
  const won = heroWon(hand, heroSeat)

  const hc = hand.ourHoleCards
  let holeCards = null
  if (hc !== null && typeof hc === 'object' && !Array.isArray(hc)) {
    if (typeof hc.card1 === 'string' && typeof hc.card2 === 'string') holeCards = `${hc.card1}${hc.card2}`
  }

  return {
    ref: ref ?? null,
    isWalk,
    flopTexture: texture,
    posGroup: positionGroupOrNull(typeof hand.heroPositionName === 'string' ? hand.heroPositionName : null),
    holeCards,
    flopStrength: flopDealt ? classifyStrength(holeCards, flopCards) : null,
    netBB: netBB(hand, actions, heroSeat),
    stackBB: stackBB(hand, actions, heroSeat),
    openerPosGroup: openerPosGroup(actions, heroSeat),
    heroVpip: heroVpip(actions, heroSeat),
    openedPot: opened,
    facedThreeBetAfterOpen: faced3,
    foldedToThreeBet: foldedTo3,
    limped: limp[0],
    limpFacedRaise: limp[1],
    limpFolded: limp[2],
    bbFacedSteal: bb[0],
    bbFoldedToSteal: bb[1],
    flopFacingResponse: facingResponse(actions, heroSeat, 'flop'),
    turnFacingResponse: facingResponse(actions, heroSeat, 'turn'),
    riverFacingResponse: facingResponse(actions, heroSeat, 'river'),
    sawFlop,
    wentToShowdown,
    wonAtShowdown: wentToShowdown && won,
    wonWithoutShowdown: sawFlop && !reachedShowdown && won,
  }
}
