// Pure grouping of replay steps into street sections for the action log.
// -> [{ street, startIdx, potStart, cards: [new board cards], rows: [{ idx, step }] }]
export function buildLog(steps) {
  const groups = []
  let prevPot = 0
  steps.forEach((step, idx) => {
    let g = groups[groups.length - 1]
    if (!g || g.street !== step.street) {
      g = { street: step.street, startIdx: idx, potStart: prevPot, cards: [], rows: [] }
      groups.push(g)
    }
    g.rows.push({ idx, step })
    prevPot = step.pot
  })
  let known = 0
  for (const g of groups) {
    const board = g.rows[g.rows.length - 1].step.board || []
    g.cards = board.slice(known)
    known = Math.max(known, board.length)
  }
  return groups
}

// 'past' (already happened), 'active' (current step), 'future' (not reached yet).
export const rowState = (idx, current) => (idx < current ? 'past' : idx === current ? 'active' : 'future')

export const STREET_TONE = { preflop: 'pre', flop: 'flop', turn: 'turn', river: 'river', showdown: 'show' }
export const ACTION_TONE = { fold: 'fold', check: 'check', call: 'call', bet: 'bet', raise: 'bet', allin: 'allin', blind: 'blind' }
