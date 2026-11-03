// Pure hand-replay math: per-step pot, stacks, bets, folded seats and board.
//
// Amount rules (CLAUDE.md "Action Amount Rules"):
//  - preflop bet/raise/all-in store the TOTAL bet for the round
//  - postflop raise/all-in store the ADDITIONAL amount (see flag below)
//  - calls store the chips actually put in
// UNVERIFIED against prod data: if postflop raises turn out to be totals,
// flip POSTFLOP_RAISE_IS_ADDITIONAL.
import { getPositionName } from '../../lib/hand/positions.js'

export const POSTFLOP_RAISE_IS_ADDITIONAL = true
const STREETS = ['preflop', 'flop', 'turn', 'river']
const norm = (a) => (a || '').toLowerCase().replace(/[\s_-]/g, '')
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null)

function isBlind(a) { return ['smallblind', 'bigblind', 'postsb', 'postbb'].includes(norm(a)) }
function kindOf(a) {
  const n = norm(a)
  if (isBlind(n)) return 'blind'
  if (n === 'allin') return 'allin'
  return n
}

function collectSeats(hand, actions) {
  const set = new Set()
  Object.keys(hand.playerNames || {}).forEach((k) => set.add(Number(k)))
  actions.forEach((a) => set.add(Number(a.player)))
  if (hand.heroSeatNumber) set.add(Number(hand.heroSeatNumber))
  return [...set].filter((n) => n > 0).sort((a, b) => a - b)
}

function buildSeats(hand, actions) {
  const hero = Number(hand.heroSeatNumber) || null
  const button = Number(hand.buttonPosition) || 1
  const count = Number(hand.playerCount) || collectSeats(hand, actions).length
  const names = hand.playerNames || {}
  return collectSeats(hand, actions).map((seat) => {
    const firstAct = actions.find((a) => Number(a.player) === seat)
    const rec = actions.find((a) => Number(a.player) === seat && a.playerPosition)
    return {
      seat,
      isHero: seat === hero,
      name: seat === hero ? null : names[String(seat)] || `P${seat}`, // hero label is translated in the UI
      position: (rec && rec.playerPosition) || (seat === hero && hand.heroPositionName) || getPositionName(seat, button, count),
      startStack: firstAct ? num(firstAct.playerStack) : null,
    }
  })
}

// Blinds are sometimes absent from the action list; post them from positions.
function syntheticBlinds(hand, seats, actions) {
  if (actions.some((a) => isBlind(a.action))) return []
  const sb = num(hand.smallBlind), bb = num(hand.bigBlind)
  const pos = (p) => seats.find((s) => s.position === p)
  const out = []
  const sbSeat = pos('SB') || (seats.length === 2 ? pos('BTN') : null)
  if (sb && sbSeat) out.push({ seat: sbSeat.seat, amount: sb })
  if (bb && pos('BB')) out.push({ seat: pos('BB').seat, amount: bb })
  return out
}

function visibleBoard(hand, street) {
  const b = hand.boardCards || {}
  const idx = STREETS.indexOf(street)
  const out = []
  if (idx >= 1) out.push(...(b.flop || []))
  if (idx >= 2 && b.turn) out.push(b.turn)
  if (idx >= 3 && b.river) out.push(b.river)
  return out
}

function allBoard(hand) { return visibleBoard(hand, 'river') }

function putIn(kind, amount, street, bet, currentBet) {
  const amt = amount == null ? null : amount
  if (kind === 'call') return amt != null ? amt : Math.max(0, currentBet - bet)
  if (kind === 'blind') return amt || 0
  if (kind === 'bet' || kind === 'raise' || kind === 'allin') {
    if (amt == null) return 0
    const additional = street !== 'preflop' && POSTFLOP_RAISE_IS_ADDITIONAL && kind !== 'bet'
    if (additional || (street !== 'preflop' && kind === 'bet')) return amt
    return Math.max(0, amt - bet)
  }
  return 0
}

function snapshot(st, extra) {
  return { ...extra, pot: st.pot, stacks: { ...st.stacks }, bets: { ...st.bets }, folded: [...st.folded] }
}

function winnersOf(hand) {
  if (hand.isChoppedPot && Array.isArray(hand.choppedWinners) && hand.choppedWinners.length) {
    return hand.choppedWinners.map(Number)
  }
  return hand.winnerId ? [Number(hand.winnerId)] : []
}

function resultStep(hand, st) {
  const winners = winnersOf(hand)
  const pot = num(hand.potAmount) > 0 ? hand.potAmount : st.pot
  const stacks = { ...st.stacks }
  const share = hand.individualShares || {}
  winners.forEach((w) => {
    const s = num(share[w]) ?? num(share[String(w)]) ?? pot / winners.length
    if (stacks[w] != null) stacks[w] += s
  })
  return {
    kind: 'result', street: 'showdown', seat: null, pot, stacks, bets: {}, folded: [...st.folded],
    board: allBoard(hand), winners,
  }
}

export function buildReplay(hand) {
  const actions = Array.isArray(hand.actions) ? hand.actions : []
  const seats = buildSeats(hand, actions)
  const st = { pot: 0, stacks: {}, bets: {}, folded: new Set(), currentBet: 0, street: 'preflop' }
  seats.forEach((s) => { st.stacks[s.seat] = s.startStack; st.bets[s.seat] = 0 })
  const steps = [snapshot({ ...st, folded: [] }, { kind: 'deal', street: 'preflop', seat: null, board: [] })]
  const apply = (seat, kind, amount, street) => {
    if (street !== st.street) { st.street = street; st.currentBet = 0; seats.forEach((s) => { st.bets[s.seat] = 0 }) }
    if (kind === 'fold') { st.folded.add(seat); return 0 }
    let put = putIn(kind, amount, street, st.bets[seat] || 0, st.currentBet)
    if (st.stacks[seat] != null) put = Math.min(put, st.stacks[seat])
    st.bets[seat] = (st.bets[seat] || 0) + put
    st.pot += put
    if (st.stacks[seat] != null) st.stacks[seat] -= put
    st.currentBet = Math.max(st.currentBet, st.bets[seat])
    return put
  }
  syntheticBlinds(hand, seats, actions).forEach((b) => {
    apply(b.seat, 'blind', b.amount, 'preflop')
    steps.push(snapshot({ ...st, folded: [...st.folded] }, { kind: 'action', street: 'preflop', seat: b.seat, action: 'blind', put: b.amount, board: [] }))
  })
  actions.forEach((a) => {
    const street = STREETS.includes(a.street) ? a.street : 'preflop'
    const kind = kindOf(a.action)
    const seat = Number(a.player)
    const put = apply(seat, kind, num(a.amount), street)
    steps.push(snapshot({ ...st, folded: [...st.folded] }, {
      kind: 'action', street, seat, action: kind, put, amount: num(a.amount),
      board: visibleBoard(hand, street),
    }))
  })
  steps.push(resultStep(hand, st))
  return { seats, buttonSeat: Number(hand.buttonPosition) || null, steps }
}
