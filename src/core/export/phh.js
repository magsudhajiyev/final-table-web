// Poker Hand History (PHH) export: the TOML format used by PokerKit.
// Spec: https://github.com/uoftcprg/phh-std (written from the published
// description of the format).
//
// Layout of one hand:
//   variant = "NT"                  no-limit hold'em
//   antes, blinds_or_straddles, starting_stacks   one value per player
//   actions = ["d dh p1 AsKs", ..., "p3 cbr 6", "p1 cc", "d db Jc3d5c", ..., "p1 sm AsKs"]
//   players = [...]
//
// ASSUMPTIONS (verify with a real PokerKit load):
//  - Players are listed from the small blind clockwise, so p1 = SB, p2 = BB,
//    p3 = first to act preflop and the last player = button. Heads-up p1 is
//    the SB / button.
//  - `cbr N` is the player's TOTAL on the current street ("raise to"), blind
//    included on the preflop. `cc` is check or call.
//  - Unknown hole cards are "????"; only the hero's cards are written.
//  - A BB ante is spread per player (bb / players), as in the PokerStars
//    export, and `ante_trimming_status = true`.
//  - Seats that never acted have no stack data. Their `starting_stacks`
//    value falls back to the biggest known stack (see readHand).
//  - Extra keys (`hand`, `table`, `seat_count`, `seats`, `currency`, `year`,
//    `month`, `day`, `time`) follow the PHH metadata names; loaders ignore
//    unknown keys.
//  - Several hands go into one `.phhs` document: a `[N]` table per hand.
import { readHand, startComponents } from './pokerstars.js'

const round2 = (n) => Math.round(n * 100) / 100
const fmt = (n) => String(round2(n))
const q = (s) => JSON.stringify(String(s))
const p2 = (n) => String(n).padStart(2, '0')

function dealHole(r) {
  return r.players.map((p, i) => `d dh p${i + 1} ${p.isHero && r.heroCards ? r.heroCards.join('') : '????'}`)
}

function eventToken(ev, idx) {
  const p = `p${idx}`
  if (ev.kind === 'fold') return `${p} f`
  if (ev.kind === 'check' || ev.kind === 'call') return `${p} cc`
  return `${p} cbr ${fmt(ev.to)}`
}

/** PHH action list for a hand read by `readHand`. */
export function phhActions(r) {
  const idxOf = new Map(r.players.map((p, i) => [p.seat, i + 1]))
  const out = [...dealHole(r)]
  const deals = { flop: r.board.flop.length ? `d db ${r.board.flop.join('')}` : null, turn: r.board.turn ? `d db ${r.board.turn}` : null, river: r.board.river ? `d db ${r.board.river}` : null }
  for (const street of ['preflop', 'flop', 'turn', 'river']) {
    if (deals[street]) out.push(deals[street])
    for (const ev of r.events[street]) {
      const idx = idxOf.get(ev.seat)
      if (idx != null) out.push(eventToken(ev, idx))
    }
  }
  if (r.reachedShowdown) {
    for (const s of r.showdown) {
      const idx = idxOf.get(s.seat)
      if (idx != null) out.push(`p${idx} sm ${s.cards.join('')}`)
    }
  }
  return out
}

const list = (items) => `[${items.join(', ')}]`
const block = (items) => `[\n${items.map((i) => `  ${i},`).join('\n')}\n]`

/** Key/value lines of one hand (TOML), or null if not exportable. */
function handLines(hand, session) {
  const r = readHand(hand, session)
  if (!r) return null
  const [y, mo, d, h, mi, s] = startComponents(r)
  const blinds = r.players.map((p) => (p.seat === r.sbSeat ? r.sb : p.seat === r.bbSeat ? r.bb : 0))
  const lines = [
    'variant = "NT"',
    'ante_trimming_status = true',
    `antes = ${list(r.players.map(() => fmt(r.ante)))}`,
    `blinds_or_straddles = ${list(blinds.map(fmt))}`,
    `min_bet = ${fmt(r.bb)}`,
    `starting_stacks = ${list(r.players.map((p) => fmt(p.startStack)))}`,
    `actions = ${block(phhActions(r).map(q))}`,
    `players = ${list(r.players.map((p) => q(p.name)))}`,
    `hand = ${Number.isFinite(Number(r.handNumber)) ? Number(r.handNumber) : q(r.handNumber)}`,
    `table = ${q(session?.sessionName ?? 'Table')}`,
    `seat_count = ${r.tableSize}`,
    `seats = ${list(r.players.map((p) => p.seat))}`,
    `currency = ${q(session?.currency ?? 'USD')}`,
    `year = ${y}`,
    `month = ${mo}`,
    `day = ${d}`,
    `time = ${q(`${p2(h)}:${p2(mi)}:${p2(s)}`)}`,
  ]
  return lines
}

/** One hand as a `.phh` TOML document. '' if not exportable. */
export function handToPhh(hand, session = {}) {
  const lines = handLines(hand, session)
  return lines ? lines.join('\n') + '\n' : ''
}

/** Many hands as a `.phhs` document (a `[N]` table per hand). */
export function exportPhhs(hands, session = {}) {
  const sorted = [...hands].sort((a, b) => (a.handNumber ?? 0) - (b.handNumber ?? 0))
  const tables = []
  for (const hand of sorted) {
    const lines = handLines(hand, session)
    if (lines) tables.push([`[${tables.length + 1}]`, ...lines].join('\n'))
  }
  return tables.length ? tables.join('\n\n') + '\n' : ''
}
