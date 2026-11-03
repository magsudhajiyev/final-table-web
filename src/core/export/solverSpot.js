// Human readable "spot" summary to paste into a solver setup (GTO Wizard
// Study, GTO+, PioSolver). Everything is in big blinds.
//
// Sizing rules:
//  - preflop line: raises are labelled open / 3bet / 4bet ... with the
//    raise-to size; a limp before the first raise makes it an "iso-raise".
//  - postflop % pot: for a bet, chips / pot. For a raise, the extra chips
//    over the call, divided by the pot after that call (the usual solver
//    sizing). Uncalled chips are returned to the bettor before the next
//    street's pot is counted.
//  - effective stack: second largest starting stack among the players still
//    in the hand at the end (all players if fewer than two are left).
//    Seats that never acted have no stack data and are ignored.
import { readHand } from './pokerstars.js'

const SEPARATOR = '\n\n----------------------------------------\n\n'

function makeFmt(bb) {
  return (chips) => {
    if (!(bb > 0)) return `${chips}`
    const v = Math.round((chips / bb) * 10) / 10
    return `${Number.isInteger(v) ? v : v.toFixed(1)}bb`
  }
}

function makeLabel(r) {
  return (seat) => {
    const logged = r.positions.get(seat)
    if (logged) return logged
    if (seat === r.sbSeat) return 'SB'
    if (seat === r.bbSeat) return 'BB'
    if (seat === r.button) return 'BTN'
    return `Seat ${seat}`
  }
}

/** Seats still in after each street, folds applied in order. */
function aliveAfter(r) {
  const alive = new Set(r.players.map((p) => p.seat))
  const out = {}
  for (const street of ['preflop', 'flop', 'turn', 'river']) {
    for (const ev of r.events[street]) if (ev.kind === 'fold') alive.delete(ev.seat)
    out[street] = new Set(alive)
  }
  return out
}

/** Pot at the start of each street and the extra chips returned (uncalled). */
export function potsByStreet(r) {
  let pot = r.sb + r.bb + r.ante * r.players.length
  const start = {}
  for (const street of ['preflop', 'flop', 'turn', 'river']) {
    start[street] = pot
    const committed = new Map()
    if (street === 'preflop') {
      committed.set(r.sbSeat, r.sb)
      committed.set(r.bbSeat, r.bb)
    }
    for (const ev of r.events[street]) {
      pot += ev.put
      committed.set(ev.seat, ev.to)
    }
    pot -= uncalledOf(committed)
  }
  return start
}

function uncalledOf(committed) {
  const vals = [...committed.values()].sort((a, b) => b - a)
  return vals.length >= 2 && vals[0] > vals[1] ? vals[0] - vals[1] : 0
}

function effectiveStack(r, alive) {
  const pool = r.players.filter((p) => p.stackKnown)
  const inHand = pool.filter((p) => alive.has(p.seat))
  const use = (inHand.length >= 2 ? inHand : pool).map((p) => p.startStack).sort((a, b) => b - a)
  if (use.length === 0) return null
  return use.length === 1 ? use[0] : use[1]
}

function preflopLine(r, label, fmt) {
  const parts = []
  let raises = 0
  let limpers = 0
  for (const ev of r.events.preflop) {
    const pos = label(ev.seat)
    if (ev.kind === 'fold') continue
    if (ev.kind === 'check') {
      parts.push(`${pos} check`)
    } else if (ev.kind === 'call') {
      if (raises === 0) limpers++
      const word = raises === 0 ? (ev.seat === r.sbSeat ? 'complete' : 'limp') : 'call'
      parts.push(`${pos} ${word}${ev.allIn ? ' all-in' : ''}`)
    } else {
      raises++
      const name = raises === 1 ? (limpers > 0 ? 'iso-raise' : 'open') : `${raises + 1}bet`
      parts.push(`${pos} ${name} ${fmt(ev.to)}${ev.allIn ? ' (all-in)' : ''}`)
    }
  }
  return parts.length ? parts.join(', ') : 'Folds to the big blind (walk)'
}

function describeEvent(ev, pot, label, fmt) {
  const pos = label(ev.seat)
  const toCall = ev.level - ev.committedBefore
  switch (ev.kind) {
    case 'fold':
      return `${pos} folds`
    case 'check':
      return `${pos} checks`
    case 'call':
      return `${pos} calls ${fmt(ev.put)}${ev.allIn ? ' (all-in)' : ''}`
    case 'bet':
      return `${pos} bets ${fmt(ev.put)} (${pct(ev.put, pot)}% pot)${ev.allIn ? ' all-in' : ''}`
    default:
      return `${pos} raises to ${fmt(ev.to)} (${pct(ev.put - toCall, pot + toCall)}% pot)${ev.allIn ? ' all-in' : ''}`
  }
}

const pct = (chips, pot) => (pot > 0 ? Math.round((chips / pot) * 100) : 0)

function streetLines(r, label, fmt, starts) {
  const lines = []
  const cards = { flop: r.board.flop, turn: r.board.turn ? [r.board.turn] : [], river: r.board.river ? [r.board.river] : [] }
  for (const street of ['flop', 'turn', 'river']) {
    const evs = r.events[street]
    if (!evs.length) continue
    let pot = starts[street]
    const acts = []
    for (const ev of evs) {
      acts.push(describeEvent(ev, pot, label, fmt))
      pot += ev.put
    }
    const name = street[0].toUpperCase() + street.slice(1)
    lines.push(`${name} ${cards[street].join(' ')} (pot ${fmt(starts[street])}): ${acts.join(', ')}`)
  }
  return lines
}

function boardLine(r) {
  const parts = []
  if (r.board.flop.length) parts.push(r.board.flop.join(' '))
  if (r.board.turn) parts.push(r.board.turn)
  if (r.board.river) parts.push(r.board.river)
  return parts.join(' | ')
}

/** One hand as a solver spot summary. '' if the hand is not exportable. */
export function handToSolverSpot(hand, session = {}) {
  const r = readHand(hand, session)
  if (!r) return ''
  const fmt = makeFmt(r.bb)
  const label = makeLabel(r)
  const alive = aliveAfter(r)
  const starts = potsByStreet(r)
  const sawFlop = r.events.flop.length > 0 || r.board.flop.length > 0

  const format = r.tournament ? 'Tournament' : 'Cash'
  const ante = r.hasBBante ? `, BB ante ${fmt(r.bb)}` : ''
  const lines = [
    `Spot: Final Table hand #${r.handNumber}`,
    `Format: ${format} NLHE, ${r.tableSize}-max table, ${r.players.length} players dealt, blinds ${r.sb}/${r.bb}${ante}`,
    `Positions: ${[...r.players].map((p) => `${label(p.seat)}${p.isHero ? ' (Hero)' : ''}`).join(', ')}`,
  ]
  const eff = effectiveStack(r, alive.river)
  if (eff != null) lines.push(`Effective stack: ${fmt(eff)}`)
  lines.push(
    sawFlop
      ? `Players left at the flop: ${alive.preflop.size} (${[...r.players].filter((p) => alive.preflop.has(p.seat)).map((p) => label(p.seat)).join(', ')})`
      : 'Hand ended preflop',
  )
  lines.push(`Preflop line: ${preflopLine(r, label, fmt)}`)
  if (sawFlop) lines.push(`Pot on the flop: ${fmt(starts.flop)}`)
  const board = boardLine(r)
  if (board) lines.push(`Board: ${board}`)
  if (r.heroSeat != null) {
    lines.push(`Hero: ${label(r.heroSeat)}${r.heroCards ? ` holding ${r.heroCards.join('')}` : ' (cards not logged)'}`)
  }
  lines.push(...streetLines(r, label, fmt, starts))
  return lines.join('\n')
}

/** Many hands, sorted by number, separated by a divider line. */
export function exportSolverSpots(hands, session = {}) {
  const sorted = [...hands].sort((a, b) => (a.handNumber ?? 0) - (b.handNumber ?? 0))
  return sorted
    .map((h) => handToSolverSpot(h, session))
    .filter((s) => s !== '')
    .join(SEPARATOR)
}
