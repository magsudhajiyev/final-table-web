// Port of poker_friend_app/lib/services/stats_calculator.dart (StatsCalculator).
// Pure functions over action lists (Firestore hand `actions` maps).
// Public API: playerFoldedPreflop, isBlindAction, isRaiseAction, isBetAction,
// isAggressiveAction, didPlayerThreeBet, hadThreeBetOpportunity, facedThreeBet,
// didFoldTo3Bet, hadCbetOpportunity, didCbet, hadStealOpportunity, didSteal,
// hadCheckRaiseFlopOpportunity, didCheckRaiseFlop, isWalkHand, isBigBlind,
// findBigBlindSeat, isSmallBlind, findSmallBlindSeat, hadBlindDefendOpportunity,
// didBlindDefend, seatFlags(actions, seat), handStats(hand).
import { lowerStr, upperStr, intOrNull } from './handUtils.js'

const street = (a) => lowerStr(a.street)
const kind = (a) => lowerStr(a.action)
const pid = (a) => intOrNull(a.player)

export function playerFoldedPreflop(actions, seat) {
  for (const raw of actions) {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) continue
    if (raw.player === seat && raw.action === 'fold' && raw.street === 'preflop') return true
  }
  return false
}

export function isBlindAction(action) {
  const t = typeof action.action === 'string' ? action.action.toLowerCase() : null
  return t === 'small blind' || t === 'big blind' || t === 'ante'
}

export function isRaiseAction(actionType) {
  const t = actionType.toLowerCase()
  return t === 'raise' || t === 'all-in'
}

export function isBetAction(actionType) {
  const t = actionType.toLowerCase()
  return t === 'bet' || t === 'all-in'
}

export function isAggressiveAction(actionType) {
  const t = actionType.toLowerCase()
  return t === 'bet' || t === 'raise' || t === 'all-in'
}

export function didPlayerThreeBet(actions, seat) {
  let raiseCount = 0
  for (const a of actions) {
    if (street(a) !== 'preflop') continue
    if (!isRaiseAction(kind(a))) continue
    raiseCount++
    if (raiseCount === 2 && pid(a) === seat) return true
    if (raiseCount >= 2) break
  }
  return false
}

export function hadThreeBetOpportunity(actions, seat) {
  let totalRaiseCount = 0
  for (const a of actions) {
    if (street(a) !== 'preflop') continue
    const playerId = pid(a)
    if (isRaiseAction(kind(a))) {
      if (playerId === seat && totalRaiseCount === 1) return true
      totalRaiseCount++
    } else if (playerId === seat) {
      if (totalRaiseCount === 1) return true
    }
  }
  return false
}

export function facedThreeBet(actions, seat) {
  let raiseCount = 0
  let playerRaised = false
  for (const a of actions) {
    if (street(a) !== 'preflop') continue
    if (isRaiseAction(kind(a))) {
      raiseCount++
      if (pid(a) === seat) playerRaised = true
      else if (playerRaised && raiseCount >= 2) return true
    }
  }
  return false
}

export function didFoldTo3Bet(actions, seat) {
  let raiseCount = 0
  let playerRaised = false
  let faced3Bet = false
  for (const a of actions) {
    if (street(a) !== 'preflop') continue
    const playerId = pid(a)
    const type = kind(a)
    if (isRaiseAction(type)) {
      raiseCount++
      if (playerId === seat) playerRaised = true
      else if (playerRaised && raiseCount >= 2) faced3Bet = true
    }
    if (type === 'fold' && playerId === seat && faced3Bet) return true
  }
  return false
}

export function hadCbetOpportunity(actions, seat) {
  let lastPreflopAggressor = null
  let sawFlop = false
  for (const a of actions) {
    const s = street(a)
    if (s === 'preflop') {
      if (isAggressiveAction(kind(a))) lastPreflopAggressor = pid(a)
    } else if (s === 'flop') {
      sawFlop = true
      break
    }
  }
  return sawFlop && lastPreflopAggressor === seat
}

export function didCbet(actions, seat) {
  if (!hadCbetOpportunity(actions, seat)) return false
  for (const a of actions) {
    if (street(a) !== 'flop') continue
    if (pid(a) === seat && isBetAction(kind(a))) return true
  }
  return false
}

export function hadStealOpportunity(actions, seat) {
  let playerPosition = null
  for (const a of actions) {
    if (street(a) !== 'preflop') continue
    if (pid(a) === seat && playerPosition === null) {
      playerPosition = upperStr(a.playerPosition)
      break
    }
  }
  const isStealPosition =
    playerPosition === 'CO' || playerPosition === 'BTN' ||
    playerPosition === 'BU' || playerPosition === 'SB'
  if (!isStealPosition) return false

  let unopened = true
  for (const a of actions) {
    if (street(a) !== 'preflop') continue
    const type = kind(a)
    if (pid(a) === seat) break
    if (isAggressiveAction(type) || (type === 'call' && !isBlindAction(a))) {
      unopened = false
      break
    }
  }
  return unopened
}

export function didSteal(actions, seat) {
  if (!hadStealOpportunity(actions, seat)) return false
  for (const a of actions) {
    if (street(a) !== 'preflop') continue
    if (pid(a) === seat && isRaiseAction(kind(a))) return true
  }
  return false
}

export function hadCheckRaiseFlopOpportunity(actions, seat) {
  let checked = false
  let facedBetAfterCheck = false
  for (const a of actions) {
    if (street(a) !== 'flop') continue
    const playerId = pid(a)
    const type = kind(a)
    if (playerId === seat && type === 'check') checked = true
    if (checked && playerId !== seat && isAggressiveAction(type)) {
      facedBetAfterCheck = true
      break
    }
  }
  return facedBetAfterCheck
}

export function didCheckRaiseFlop(actions, seat) {
  if (!hadCheckRaiseFlopOpportunity(actions, seat)) return false
  let checked = false
  let facedBet = false
  for (const a of actions) {
    if (street(a) !== 'flop') continue
    const playerId = pid(a)
    const type = kind(a)
    if (playerId === seat && type === 'check') checked = true
    if (checked && playerId !== seat && isAggressiveAction(type)) facedBet = true
    if (checked && facedBet && playerId === seat && isRaiseAction(type)) return true
  }
  return false
}

export function isWalkHand(actions) {
  let foldCount = 0
  let anyNonFoldPreflop = false
  for (const a of actions) {
    if (street(a) !== 'preflop') continue
    const type = kind(a)
    if (isBlindAction({ action: type })) continue
    if (type === 'fold') foldCount++
    else {
      anyNonFoldPreflop = true
      break
    }
  }
  return foldCount > 0 && !anyNonFoldPreflop
}

export function isBigBlind(actions, seat) {
  for (const a of actions) {
    const playerId = pid(a)
    if (playerId === seat && kind(a) === 'big blind') return true
    if (playerId === seat && upperStr(a.playerPosition) === 'BB') return true
  }
  return false
}

export function findBigBlindSeat(actions) {
  for (const a of actions) {
    if (kind(a) === 'big blind') return pid(a)
    if (upperStr(a.playerPosition) === 'BB') return pid(a)
  }
  return null
}

export function isSmallBlind(actions, seat) {
  for (const a of actions) {
    const playerId = pid(a)
    if (playerId === seat && kind(a) === 'small blind') return true
    if (playerId === seat && upperStr(a.playerPosition) === 'SB') return true
  }
  return false
}

export function findSmallBlindSeat(actions) {
  for (const a of actions) {
    if (kind(a) === 'small blind') return pid(a)
    if (upperStr(a.playerPosition) === 'SB') return pid(a)
  }
  return null
}

export function hadBlindDefendOpportunity(actions, seat) {
  if (!isBigBlind(actions, seat) && !isSmallBlind(actions, seat)) return false
  if (isWalkHand(actions)) return false
  for (const a of actions) {
    if (street(a) !== 'preflop') continue
    if (isRaiseAction(kind(a))) return true
  }
  return false
}

export function didBlindDefend(actions, seat) {
  if (!hadBlindDefendOpportunity(actions, seat)) return false
  for (const a of actions) {
    if (street(a) !== 'preflop') continue
    if (pid(a) !== seat) continue
    if (isBlindAction(a)) continue
    const type = kind(a)
    if (type === 'call' || isRaiseAction(type)) return true
    if (type === 'fold') return false
  }
  return false
}

/** All per-seat flags (shape matches the golden `stats.hero` / `stats.seats[n]`). */
export function seatFlags(actions, seat) {
  return {
    foldedPreflop: playerFoldedPreflop(actions, seat),
    threeBet: didPlayerThreeBet(actions, seat),
    threeBetOpportunity: hadThreeBetOpportunity(actions, seat),
    facedThreeBet: facedThreeBet(actions, seat),
    foldToThreeBet: didFoldTo3Bet(actions, seat),
    cbetOpportunity: hadCbetOpportunity(actions, seat),
    cbet: didCbet(actions, seat),
    stealOpportunity: hadStealOpportunity(actions, seat),
    steal: didSteal(actions, seat),
    checkRaiseOpportunity: hadCheckRaiseFlopOpportunity(actions, seat),
    checkRaise: didCheckRaiseFlop(actions, seat),
    isBigBlind: isBigBlind(actions, seat),
    isSmallBlind: isSmallBlind(actions, seat),
    blindDefendOpportunity: hadBlindDefendOpportunity(actions, seat),
    blindDefend: didBlindDefend(actions, seat),
  }
}

/** Whole-hand stats (shape matches the golden `stats` object). */
export function handStats(hand) {
  const a = hand.actions.map((x) => ({ ...x }))
  const seatSet = new Set([
    ...Object.keys(hand.playerNames || {}).map((k) => parseInt(k, 10)),
    ...a.map((x) => x.player),
  ])
  const seats = [...seatSet].sort((x, y) => x - y)
  const heroSeat = hand.heroSeatNumber ?? null
  const seatMap = {}
  for (const s of seats) seatMap[String(s)] = seatFlags(a, s)
  return {
    heroSeat,
    isWalk: isWalkHand(a),
    bigBlindSeat: findBigBlindSeat(a),
    smallBlindSeat: findSmallBlindSeat(a),
    hero: heroSeat == null ? null : seatFlags(a, heroSeat),
    seats: seatMap,
    actionFlags: a.map((x) => ({
      isBlind: isBlindAction(x),
      isRaise: isRaiseAction(x.action),
      isBet: isBetAction(x.action),
      isAggressive: isAggressiveAction(x.action),
    })),
  }
}
