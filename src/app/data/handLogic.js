// Pure hand logic. Mirrors session_hands_screen's history filter and
// HandCompleteness (lib/models/hand_completeness.dart).

// null / unknown -> 'full' (legacy documents).
export function completenessOf(hand) {
  const v = hand && hand.completeness
  return ['fold_tick', 'preflop', 'flagged', 'reconstructed', 'full'].includes(v) ? v : 'full'
}

export const showsInHandHistory = (c) => c === 'reconstructed' || c === 'full'
export const isAnalyzable = (c) => c === 'full'

const norm = (a) => (a || '').toLowerCase().replace(/[\s_-]/g, '')

function heroFoldedPreflop(hand) {
  const seat = Number(hand.heroSeatNumber)
  if (!seat || !Array.isArray(hand.actions)) return false
  return hand.actions.some(
    (a) => Number(a.player) === seat && (a.street || 'preflop') === 'preflop' && norm(a.action) === 'fold',
  )
}

export function isVisibleHand(hand) {
  if (hand.isScouted === true) return false
  if (!showsInHandHistory(completenessOf(hand))) return false
  return !heroFoldedPreflop(hand)
}

export function prepareHands(rows) {
  return rows
    .filter(isVisibleHand)
    .sort((a, b) => (a.handNumber || 0) - (b.handNumber || 0))
}

// 'Won' | 'Chopped' | 'Lost'
export function heroResult(hand) {
  const seat = Number(hand.heroSeatNumber)
  if (hand.isChoppedPot && Array.isArray(hand.choppedWinners) && hand.choppedWinners.map(Number).includes(seat)) {
    return 'Chopped'
  }
  return Number(hand.winnerId) === seat && seat ? 'Won' : 'Lost'
}

export function heroCards(hand) {
  const c = hand.ourHoleCards || {}
  return [c.card1, c.card2].filter(Boolean)
}

export function boardCards(hand) {
  const b = hand.boardCards || {}
  return [...(b.flop || []), ...(b.turn ? [b.turn] : []), ...(b.river ? [b.river] : [])]
}
