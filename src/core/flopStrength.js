// Port of poker_friend_app/lib/services/flop_strength.dart (FlopStrengthClassifier).
// Public API: classify(holeCards, flop) -> 'strong'|'weakPair'|'draw'|'overcards'|'air'|null;
// label(strength). holeCards is a concatenated 4-codepoint string ('Q♦7♦').
const RANK_VALUES = {
  '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8,
  '9': 9, T: 10, J: 11, Q: 12, K: 13, A: 14,
}

function parse(card) {
  if (card.length < 2) return null
  const r = card.slice(0, -1)
  if (!Object.hasOwn(RANK_VALUES, r)) return null
  return [RANK_VALUES[r], card.slice(-1)]
}

export function classify(holeCards, flop) {
  if (holeCards == null || flop == null || !Array.isArray(flop) || flop.length !== 3) return null
  const runes = Array.from(holeCards) // code points, like Dart runes
  if (runes.length !== 4) return null
  const h1 = parse(runes.slice(0, 2).join(''))
  const h2 = parse(runes.slice(2, 4).join(''))
  if (!h1 || !h2) return null

  const board = []
  for (const c of flop) {
    if (typeof c !== 'string') return null
    const p = parse(c)
    if (!p) return null
    board.push(p)
  }
  const boardRanks = board.map((b) => b[0])
  const boardTop = boardRanks.reduce((a, b) => (a > b ? a : b))

  const pocketPair = h1[0] === h2[0]
  const pairsBoard = boardRanks.includes(h1[0]) || boardRanks.includes(h2[0])
  if (pairsBoard) {
    const pairedRank = boardRanks.includes(h1[0]) ? h1[0] : h2[0]
    const both = boardRanks.includes(h1[0]) && boardRanks.includes(h2[0])
    if (both || pairedRank === boardTop) return 'strong'
    return 'weakPair'
  }
  if (pocketPair) return h1[0] > boardTop ? 'strong' : 'weakPair'

  for (const suit of new Set([h1[1], h2[1]])) {
    const total =
      board.filter((b) => b[1] === suit).length +
      (h1[1] === suit ? 1 : 0) +
      (h2[1] === suit ? 1 : 0)
    if (total >= 4) return 'draw'
  }
  const all = new Set([...boardRanks, h1[0], h2[0]])
  if (all.has(14)) all.add(1)
  const holeRanks = new Set([h1[0], h2[0]])
  if (h1[0] === 14 || h2[0] === 14) holeRanks.add(1)
  const sorted = [...all].sort((a, b) => a - b)
  for (let lo = 1; lo <= 10; lo++) {
    const window = sorted.filter((r) => r >= lo && r <= lo + 4)
    if (window.length >= 4 && window.some((r) => holeRanks.has(r))) return 'draw'
  }

  if (h1[0] > boardTop && h2[0] > boardTop) return 'overcards'
  return 'air'
}

export function label(s) {
  switch (s) {
    case 'strong': return 'top pair+'
    case 'weakPair': return 'weak pair'
    case 'draw': return 'draw'
    case 'overcards': return 'overcards'
    case 'air': return 'air'
    default: return undefined
  }
}
