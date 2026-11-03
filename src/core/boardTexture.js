// Port of poker_friend_app/lib/services/board_texture.dart (BoardTextureClassifier).
// Public API: classifyFlop(flop) -> 'paired'|'monotone'|'wet'|'dry'|null; label(t).
// Cards use single-char ranks ('T' not '10') + one suit symbol; anything else -> null.
const RANK_VALUES = {
  '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8,
  '9': 9, T: 10, J: 11, Q: 12, K: 13, A: 14,
}

export function classifyFlop(flop) {
  if (flop == null || !Array.isArray(flop) || flop.length !== 3) return null
  const ranks = []
  const suits = []
  for (const card of flop) {
    if (typeof card !== 'string' || card.length < 2) return null
    const rank = Object.hasOwn(RANK_VALUES, card.slice(0, -1)) ? RANK_VALUES[card.slice(0, -1)] : null
    if (rank == null) return null
    ranks.push(rank)
    suits.push(card.slice(-1))
  }
  if (new Set(ranks).size < 3) return 'paired'
  if (new Set(suits).size === 1) return 'monotone'

  const twoTone = new Set(suits).size === 2
  ranks.sort((a, b) => a - b)
  const span = ranks[2] - ranks[0]
  // Ace also plays low: max(1, r0, r1) - 1
  const wheelSpan = ranks.includes(14) ? Math.max(1, ranks[0], ranks[1]) - 1 : span
  const connected = span <= 4 || wheelSpan <= 4
  if (twoTone || connected) return 'wet'
  return 'dry'
}

/** Dart BoardTextureClassifier.label: enum name is the label. */
export function label(t) {
  return t
}
