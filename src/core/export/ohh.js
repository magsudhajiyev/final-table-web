// Open Hand History (OHH) export. Spec: https://hh-specs.handhistory.org
// (spec 1.4.x). Written against the published pages for the action, round,
// pot and player objects and the PokerStars cash example.
//
// ASSUMPTIONS (verify against a real importer):
//  - `amount` of Bet / Raise / Call / Post is the chips the player ADDED to
//    the pot with that action ("the amount the player put into the pot for
//    this action"), not the raise-to total. The PokerStars sample agrees.
//  - A BB ante is spread per player (bb / players) like the PokerStars
//    export; `ante_amount` is that per-player value and every seat gets a
//    "Post Ante". Odd splits (bb / 7) are rounded to 2 decimals.
//  - The uncalled part of a last bet stays in the action amounts. It is NOT
//    in `pots[].amount` and not in `win_amount`.
//  - Player `id` equals the seat number.
//  - Seats that never acted have no stack data. `starting_stack` falls back
//    to the biggest known stack of the hand (readHand's `startStack`).
//  - Tournament hands carry a minimal `tournament_info` (the buy-in comes
//    from the session, fee 0, `initial_stack` is the biggest stack seen,
//    speed "Normal"). The real level and tournament id are not stored.
//  - Currency is `session.currency` or "USD" (the PokerStars export also
//    assumes USD).
//  - `spec_version` is "1.4.6", the version used in the spec's own examples.
import { readHand, generateTournamentId, startIsoUtc } from './pokerstars.js'

const SPEC_VERSION = '1.4.6'
const STREET_NAMES = { preflop: 'Preflop', flop: 'Flop', turn: 'Turn', river: 'River' }
const ACTION_NAMES = { fold: 'Fold', check: 'Check', call: 'Call', bet: 'Bet', raise: 'Raise' }

const round2 = (n) => Math.round(n * 100) / 100

/** Appends numbered actions to a round. */
function makeRound(id, street, cards) {
  const round = { id, street, cards, actions: [] }
  const add = (a) => {
    round.actions.push({ action_number: round.actions.length + 1, ...a })
    return round
  }
  return { round, add }
}

function preflopRound(r) {
  const { round, add } = makeRound(0, 'Preflop', [])
  if (r.ante > 0) {
    for (const p of [...r.players].sort((a, b) => a.seat - b.seat)) {
      add({ player_id: p.seat, action: 'Post Ante', amount: round2(r.ante), is_allin: false })
    }
  }
  if (r.sbSeat !== 0) add({ player_id: r.sbSeat, action: 'Post SB', amount: r.sb, is_allin: false })
  add({ player_id: r.bbSeat, action: 'Post BB', amount: r.bb, is_allin: false })
  if (r.heroSeat != null && r.heroCards) {
    add({ player_id: r.heroSeat, action: 'Dealt Cards', amount: 0, is_allin: false, cards: r.heroCards })
  }
  for (const ev of r.events.preflop) add(eventAction(ev))
  return round
}

function eventAction(ev) {
  return {
    player_id: ev.seat,
    action: ACTION_NAMES[ev.kind],
    amount: round2(ev.put),
    is_allin: ev.allIn,
  }
}

function streetRounds(r) {
  const cards = { flop: r.board.flop, turn: r.board.turn ? [r.board.turn] : [], river: r.board.river ? [r.board.river] : [] }
  const out = []
  for (const street of ['flop', 'turn', 'river']) {
    const evs = r.events[street]
    if (!cards[street].length && !evs.length) continue
    const { round, add } = makeRound(out.length + 1, STREET_NAMES[street], cards[street])
    for (const ev of evs) add(eventAction(ev))
    out.push(round)
  }
  return out
}

function showdownRound(r, id) {
  if (!r.reachedShowdown) return []
  const { round, add } = makeRound(id, 'Showdown', undefined)
  delete round.cards
  for (const s of r.showdown) {
    add({ player_id: s.seat, action: 'Shows Cards', amount: 0, is_allin: false, cards: s.cards })
  }
  return [round]
}

function pots(r) {
  const amount = round2(r.potAmount - (r.uncalled?.amount ?? 0))
  return [
    {
      number: 0,
      amount,
      rake: 0,
      player_wins: r.winners.map((w) => ({ player_id: w.seat, win_amount: round2(w.amount), contributed_rake: 0 })),
    },
  ]
}

function tournamentInfo(r, session, startUtc) {
  const stacks = r.players.map((p) => p.startStack)
  return {
    name: session?.sessionName ?? '',
    start_date_utc: startUtc,
    type: 'MTT',
    buyin_amount: Number(session?.buyInAmount ?? 0),
    currency: session?.currency ?? 'USD',
    fee_amount: 0,
    bounty_fee_amount: 0,
    tournament_number: generateTournamentId(r.sessionId),
    flags: [],
    initial_stack: round2(Math.max(...stacks, 0)),
    speed: { type: 'Normal', round_time: 0 },
  }
}

/** One hand as an OHH object `{ ohh: {...} }`, or null if not exportable. */
export function handToOhh(hand, session = {}) {
  const r = readHand(hand, session)
  if (!r) return null
  const startUtc = startIsoUtc(r)
  const ohh = {
    spec_version: SPEC_VERSION,
    internal_version: SPEC_VERSION,
    network_name: 'Final Table',
    site_name: 'Final Table',
    game_type: 'Holdem',
    bet_limit: { bet_type: 'NL', bet_cap: 0 },
    table_size: r.tableSize,
    table_name: String(session?.sessionName ?? 'Table'),
    game_number: r.handId,
    start_date_utc: startUtc,
    currency: session?.currency ?? 'USD',
    ante_amount: round2(r.ante),
    small_blind_amount: r.sb,
    big_blind_amount: r.bb,
    dealer_seat: r.button,
    hero_player_id: r.heroSeat,
    players: [...r.players]
      .sort((a, b) => a.seat - b.seat)
      .map((p) => ({ id: p.seat, seat: p.seat, name: p.name, starting_stack: round2(p.startStack) })),
  }
  if (r.tournament) {
    ohh.tournament = true
    ohh.tournament_info = tournamentInfo(r, session, startUtc)
  }
  const rounds = [preflopRound(r), ...streetRounds(r)]
  rounds.push(...showdownRound(r, rounds.length))
  ohh.rounds = rounds
  ohh.pots = pots(r)
  return { ohh }
}

/** Hands sorted by number. One JSON object per hand, separated by a blank line (OHH storage format). */
export function exportOhh(hands, session = {}) {
  const sorted = [...hands].sort((a, b) => (a.handNumber ?? 0) - (b.handNumber ?? 0))
  return sorted
    .map((h) => handToOhh(h, session))
    .filter(Boolean)
    .map((o) => JSON.stringify(o))
    .join('\n\n')
}
