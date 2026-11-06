// Port of lib/services/pokerstars_export_service.dart (pure formatting only).
// The output must equal the Dart goldens byte for byte (src/core/__fixtures__).
//
// This module also hosts the shared hand reading helpers (`readHand`) used by
// the OHH, PHH and solver-spot exporters, so every format agrees on stacks,
// blind seats, antes and per-action chip math.
//
// Data rules (see CLAUDE.md, "Action Amount Rules"):
//  - preflop raise: amount is the TOTAL ("raise to")
//  - postflop raise: amount is the ADDITIONAL chips on top of the current bet
//  - call: the chips actually put in
//  - BB ante: the BB posts the whole ante. Exports spread it per player
//    (bb / players), as the Dart service does.

const SUIT_MAP = [
  ['♠', 's'],
  ['♥', 'h'],
  ['♦', 'd'],
  ['♣', 'c'],
]

const STREETS = ['preflop', 'flop', 'turn', 'river']

// ── Small helpers ────────────────────────────────────────────────────

const isInt = (v) => typeof v === 'number' && Number.isInteger(v)
const num = (v) => (typeof v === 'number' ? v : null)
const lower = (v) => (v == null ? '' : String(v).toLowerCase())
const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v)

/** Entries of a plain object or a Map (Map keeps source key order). */
function entriesOf(x) {
  if (x instanceof Map) return [...x.entries()]
  return isObj(x) ? Object.entries(x) : []
}

const getAny = (m, k) => (m instanceof Map ? m.get(k) : m == null ? undefined : m[k])

/** HandCompleteness.parse: null / unknown -> 'full'. Only 'full' exports. */
export function isAnalyzable(hand) {
  const c = hand?.completeness
  const known = ['fold_tick', 'preflop', 'flagged', 'reconstructed', 'full']
  return typeof c !== 'string' || !known.includes(c) || c === 'full'
}

/** Dart `String.trimRight()` on a joined block. */
const trimRight = (s) => s.replace(/\s+$/, '')

// ── Card conversion ──────────────────────────────────────────────────

/** 'A♠' -> 'As', '10♠' -> 'Ts'. */
export function convertCard(card) {
  if (!card) return card
  let w = String(card).replaceAll('10', 'T')
  for (const [from, to] of SUIT_MAP) w = w.replaceAll(from, to)
  return w
}

const formatCards = (cards) => `[${cards.map(convertCard).join(' ')}]`

// ── Amount formatting ────────────────────────────────────────────────

/** Whole numbers as ints, otherwise 2 decimals with trailing zeros removed. */
export function fmtAmt(amount) {
  if (amount === Math.round(amount) && Math.abs(amount) < 1e15) {
    return String(Math.trunc(amount))
  }
  let s = amount.toFixed(2)
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '')
  return s
}

/** Dart `double.toString()`: 6 -> "6.0", 37.5 -> "37.5". */
export function dartDouble(n) {
  return Number.isInteger(n) ? n.toFixed(1) : String(n)
}

// ── Names, seats, blinds ─────────────────────────────────────────────

/** Replace characters that could break parsing. */
export function sanitizeName(name) {
  return String(name).replaceAll(':', '').replaceAll('\n', ' ').trim()
}

/** seat -> name. Hero becomes "Hero". Blank names become "Player {seat}". */
export function getPlayerNames(hand) {
  const heroSeat = isInt(hand.heroSeatNumber) ? hand.heroSeatNumber : null
  const result = new Map()
  for (const [key, value] of entriesOf(hand.playerNames)) {
    const seat = /^-?\d+$/.test(key) ? parseInt(key, 10) : null
    if (seat == null || value == null) continue
    if (seat === heroSeat) {
      result.set(seat, 'Hero')
    } else {
      const name = sanitizeName(value)
      result.set(seat, name === '' ? `Player ${seat}` : name)
    }
  }
  return result
}

export function getActiveSeats(hand) {
  return [...getPlayerNames(hand).keys()].sort((a, b) => a - b)
}

export function getActions(hand) {
  return Array.isArray(hand.actions) ? hand.actions.filter(isObj) : []
}

const isDealerBlindAction = (t) => {
  const s = lower(t)
  return s === 'small blind' || s === 'big blind' || s === 'ante'
}

/** SB/BB seats from positions, dealer-mode actions, then the button. */
export function findBlindSeats(hand, activeSeats) {
  const actions = getActions(hand)
  let sbSeat = null
  let bbSeat = null

  // Hands saved since dead button / dead SB support record the real blinds.
  // sb seat 0 = dead small blind: nobody posted it. Older hands lack the
  // fields and use the label / button fallbacks below, unchanged.
  if (isInt(hand.bbSeat)) {
    return { sb: isInt(hand.sbSeat) ? hand.sbSeat : 0, bb: hand.bbSeat }
  }

  for (const a of actions) {
    const pos = typeof a.playerPosition === 'string' ? a.playerPosition.toUpperCase() : ''
    const seat = isInt(a.player) ? a.player : 0
    if (pos === 'SB' && sbSeat == null) sbSeat = seat
    if (pos === 'BB' && bbSeat == null) bbSeat = seat
    if (pos === 'BTN/SB' && sbSeat == null) sbSeat = seat
    if (sbSeat != null && bbSeat != null) break
  }

  if (sbSeat == null || bbSeat == null) {
    for (const a of actions) {
      const t = typeof a.action === 'string' ? a.action.toLowerCase() : ''
      const seat = isInt(a.player) ? a.player : 0
      if (t === 'small blind' && sbSeat == null) sbSeat = seat
      if (t === 'big blind' && bbSeat == null) bbSeat = seat
      if (sbSeat != null && bbSeat != null) break
    }
  }

  if (sbSeat == null || bbSeat == null) {
    const btn = isInt(hand.buttonPosition) ? hand.buttonPosition : 1
    const sorted = [...activeSeats].sort((a, b) => a - b)
    if (sorted.length >= 2) {
      const btnIdx = sorted.indexOf(btn)
      if (btnIdx !== -1) {
        if (sorted.length === 2) {
          sbSeat ??= sorted[btnIdx]
          bbSeat ??= sorted[(btnIdx + 1) % sorted.length]
        } else {
          sbSeat ??= sorted[(btnIdx + 1) % sorted.length]
          bbSeat ??= sorted[(btnIdx + 2) % sorted.length]
        }
      } else {
        let startIdx = 0
        for (let i = 0; i < sorted.length; i++) {
          if (sorted[i] > btn) {
            startIdx = i
            break
          }
        }
        sbSeat ??= sorted[startIdx % sorted.length]
        bbSeat ??= sorted[(startIdx + 1) % sorted.length]
      }
    }
  }

  return { sb: sbSeat ?? 0, bb: bbSeat ?? 0 }
}

// ── Blinds / stacks ──────────────────────────────────────────────────

/** hand value ?? session value ?? 0, as a number. */
export function blindValue(hand, session, key) {
  return Number(hand[key] ?? session?.[key] ?? 0)
}

/** Starting stacks rebuilt from each player's first action (+ postings). */
export function getStartingStacks(hand, session) {
  const actions = getActions(hand)
  const activeSeats = getActiveSeats(hand)
  const blinds = findBlindSeats(hand, activeSeats)
  const sb = blindValue(hand, session, 'smallBlind')
  const bb = blindValue(hand, session, 'bigBlind')
  const hasBBante = session?.hasBBante === true
  const playerCount = activeSeats.length
  const antePerPlayer = hasBBante && playerCount > 0 ? bb / playerCount : 0

  const stacks = new Map()
  for (const a of actions) {
    const seat = isInt(a.player) ? a.player : 0
    if (seat === 0 || stacks.has(seat)) continue
    const stack = num(a.playerStack)
    if (stack == null) continue

    let starting = stack
    if (seat === blinds.sb) {
      starting += sb
      if (hasBBante) starting += antePerPlayer
    } else if (seat === blinds.bb) {
      starting += bb
      // The app deducted the full bb as ante from the BB.
      if (hasBBante) starting += bb
    } else if (hasBBante) {
      starting += antePerPlayer
    }
    stacks.set(seat, starting)
  }
  return stacks
}

// ── Ids and time ─────────────────────────────────────────────────────

function hash31(base, mult) {
  let hash = 0
  for (let i = 0; i < base.length; i++) {
    hash = (hash * mult + base.charCodeAt(i)) & 0x7fffffff
  }
  return hash
}

export function generateHandId(sessionId, handNumber) {
  const hash = hash31(`${sessionId ?? 'local'}_${handNumber}`, 31)
  return String((hash % 900000000000) + 100000000000)
}

export function generateTournamentId(sessionId) {
  const hash = hash31(sessionId ?? 'local_tourney', 37)
  return String((hash % 9000000000) + 1000000000)
}

export function getSessionId(hand, session) {
  const pick = (v) => (typeof v === 'string' ? v : null)
  return pick(session?.sessionId) ?? pick(session?.id) ?? pick(hand.sessionId)
}

/**
 * Hand start as { date, utc }. A string with a zone (Z / offset) is read in
 * UTC, one without a zone in local time. Same as Dart `DateTime.tryParse`.
 */
export function parseStart(hand) {
  const raw = hand.startTime
  if (raw instanceof Date) return { date: raw, utc: false }
  if (typeof raw === 'string') {
    const d = new Date(raw)
    if (!Number.isNaN(d.getTime())) {
      return { date: d, utc: /(Z|[+-]\d\d(:?\d\d)?)$/i.test(raw.trim()) }
    }
  }
  return { date: new Date(), utc: false }
}

const p2 = (n) => String(n).padStart(2, '0')

function startParts({ date, utc }) {
  return utc
    ? [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds()]
    : [date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds()]
}

function isTournament(hand, session) {
  return lower(hand.gameType ?? session?.gameType ?? 'cash') === 'tournament'
}

// ── Header / table / seats / blinds / hole cards ─────────────────────

function buildHeader(hand, session) {
  const handNumber = hand.handNumber ?? 1
  const sessionId = getSessionId(hand, session)
  const handId = generateHandId(sessionId, handNumber)
  const sb = Number(hand.smallBlind ?? session?.smallBlind ?? 0)
  const bb = Number(hand.bigBlind ?? session?.bigBlind ?? 0)
  const [y, mo, d, h, mi, s] = startParts(parseStart(hand))
  const dateStr = `${y}/${p2(mo)}/${p2(d)} ${p2(h)}:${p2(mi)}:${p2(s)}`

  if (isTournament(hand, session)) {
    const tourneyId = generateTournamentId(sessionId)
    const buyIn = num(session?.buyInAmount) ?? 0
    const buyInStr = buyIn > 0 ? `$${fmtAmt(buyIn)}+$0.00 USD ` : ''
    return (
      `PokerStars Hand #${handId}: Tournament #${tourneyId}, ` +
      `${buyInStr}Hold'em No Limit - Level I ` +
      `(${fmtAmt(sb)}/${fmtAmt(bb)}) - ${dateStr}`
    )
  }
  return `PokerStars Hand #${handId}: Hold'em No Limit ($${fmtAmt(sb)}/$${fmtAmt(bb)} USD) - ${dateStr}`
}

/** Table size bucket (6 / 8 / 9) from the highest seat number. */
export function tableSizeOf(hand) {
  const seats = getActiveSeats(hand)
  const maxSeat = seats.length ? seats[seats.length - 1] : 9
  return maxSeat <= 6 ? 6 : maxSeat <= 8 ? 8 : 9
}

function buildTableLine(hand, session) {
  const btn = hand.buttonPosition ?? 1
  const tableSize = tableSizeOf(hand)
  if (isTournament(hand, session)) {
    const tourneyId = generateTournamentId(getSessionId(hand, session))
    return `Table '${tourneyId} 1' ${tableSize}-max Seat #${btn} is the button`
  }
  const safeName = String(session?.sessionName ?? 'Table').replaceAll("'", '')
  return `Table '${safeName}' ${tableSize}-max Seat #${btn} is the button`
}

function buildSeatLines(hand, stacks) {
  const names = getPlayerNames(hand)
  const seats = [...names.keys()].sort((a, b) => a - b)
  return trimRight(
    seats
      .map((seat) => {
        const name = sanitizeName(names.get(seat) ?? `Player ${seat}`)
        return `Seat ${seat}: ${name} (${fmtAmt(stacks.get(seat) ?? 0)} in chips)\n`
      })
      .join(''),
  )
}

function buildBlindLines(hand, session) {
  const names = getPlayerNames(hand)
  const activeSeats = getActiveSeats(hand)
  const blinds = findBlindSeats(hand, activeSeats)
  const sb = blindValue(hand, session, 'smallBlind')
  const bb = blindValue(hand, session, 'bigBlind')
  const hasBBante = session?.hasBBante === true
  const playerCount = activeSeats.length
  const sbName = sanitizeName(names.get(blinds.sb) ?? `Player ${blinds.sb}`)
  const bbName = sanitizeName(names.get(blinds.bb) ?? `Player ${blinds.bb}`)

  let out = ''
  if (hasBBante && playerCount > 0) {
    const ante = bb / playerCount
    for (const seat of activeSeats) {
      const name = sanitizeName(names.get(seat) ?? `Player ${seat}`)
      out += `${name}: posts the ante ${fmtAmt(ante)}\n`
    }
  }
  // sb seat 0 = dead small blind: nobody posts it.
  if (blinds.sb !== 0) out += `${sbName}: posts small blind ${fmtAmt(sb)}\n`
  out += `${bbName}: posts big blind ${fmtAmt(bb)}\n`
  return trimRight(out)
}

function buildHoleCards(hand) {
  let out = '*** HOLE CARDS ***\n'
  const hole = isObj(hand.ourHoleCards) ? hand.ourHoleCards : null
  if (hole) {
    const c1 = typeof hole.card1 === 'string' ? hole.card1 : null
    const c2 = typeof hole.card2 === 'string' ? hole.card2 : null
    if (c1 && c2) out += `Dealt to Hero [${convertCard(c1)} ${convertCard(c2)}]\n`
  }
  return trimRight(out)
}

// ── Street events (shared) ───────────────────────────────────────────

/**
 * Walks every street and turns the logged actions into normalized events.
 *
 * event: {
 *   street, seat, name,
 *   kind: 'fold' | 'check' | 'call' | 'bet' | 'raise',
 *   put,       chips added to the pot by this action
 *   to,        player's total committed on this street after the action
 *   by,        printed "raises X" number (raise only)
 *   level,     street bet level before the action
 *   committedBefore,
 *   stackBefore,  logged playerStack at the action (null when missing)
 *   allIn,     true for an all-in action or a call for the whole stack
 *   psAllIn,   PokerStars prints "and is all-in"
 *   allInAction  the logged action type was 'all-in'
 * }
 * Unknown action types and dealer blind / ante actions are skipped.
 */
export function buildStreetEvents(hand, session) {
  const actions = getActions(hand)
  const names = getPlayerNames(hand)
  const bb = blindValue(hand, session, 'bigBlind')
  const sb = blindValue(hand, session, 'smallBlind')
  const blinds = findBlindSeats(hand, getActiveSeats(hand))

  const byStreet = Object.fromEntries(STREETS.map((s) => [s, []]))
  for (const a of actions) {
    const street = (typeof a.street === 'string' ? a.street.toLowerCase() : null) ?? 'preflop'
    if (byStreet[street]) byStreet[street].push(a)
  }

  const out = Object.fromEntries(STREETS.map((s) => [s, []]))
  for (const street of STREETS) {
    let level = 0
    const committed = new Map()
    if (street === 'preflop') {
      level = bb
      if (blinds.sb !== 0) committed.set(blinds.sb, sb)
      committed.set(blinds.bb, bb)
    }
    const cm = (seat) => committed.get(seat) ?? 0

    for (const a of byStreet[street]) {
      const seat = isInt(a.player) ? a.player : 0
      const type = lower(a.action)
      const amount = num(a.amount)
      const name = sanitizeName(names.get(seat) ?? `Player ${seat}`)
      if (isDealerBlindAction(type)) continue

      const ev = {
        street,
        seat,
        name,
        level,
        committedBefore: cm(seat),
        stackBefore: num(a.playerStack),
        allIn: false,
        psAllIn: false,
        allInAction: type === 'all-in',
      }
      const push = (kind, put, to, extra = {}) => {
        out[street].push({ ...ev, kind, put, to, ...extra })
      }

      if (type === 'fold') {
        push('fold', 0, cm(seat))
      } else if (type === 'check') {
        push('check', 0, cm(seat))
      } else if (type === 'call') {
        const callAmt = amount ?? level - cm(seat)
        const effective = callAmt > 0 ? callAmt : level - cm(seat)
        committed.set(seat, cm(seat) + effective)
        const stackAt = num(a.playerStack)
        const allIn = stackAt != null && stackAt > 0 && effective >= stackAt - 0.01
        push('call', effective, cm(seat), { allIn, psAllIn: allIn })
      } else if (type === 'bet') {
        const betAmt = amount ?? 0
        const before = cm(seat)
        level = betAmt
        committed.set(seat, betAmt)
        push('bet', betAmt - before, betAmt)
      } else if (type === 'raise') {
        const before = cm(seat)
        if (street === 'preflop') {
          const total = amount ?? 0
          const additional = total - level
          level = total
          committed.set(seat, total)
          const by = additional > 0 ? additional : total - before
          push('raise', total - before, total, { by })
        } else {
          const additional = amount ?? 0
          const newTotal = level + additional
          level = newTotal
          committed.set(seat, newTotal)
          push('raise', newTotal - before, newTotal, { by: additional })
        }
      } else if (type === 'all-in') {
        const amt = amount ?? 0
        const before = cm(seat)
        if (level === 0) {
          level = amt
          committed.set(seat, amt)
          push('bet', amt - before, amt, { allIn: true })
        } else if (amt > level) {
          if (street === 'preflop') {
            const additional = amt - level
            level = amt
            committed.set(seat, amt)
            push('raise', amt - before, amt, { by: additional, allIn: true, psAllIn: true })
          } else {
            const newTotal = level + amt
            level = newTotal
            committed.set(seat, newTotal)
            push('raise', newTotal - before, newTotal, { by: amt, allIn: true, psAllIn: true })
          }
        } else {
          const callAmt = amt > 0 ? amt : level - cm(seat)
          committed.set(seat, cm(seat) + callAmt)
          push('call', callAmt, cm(seat), { allIn: true, psAllIn: true })
        }
      }
    }
  }
  return out
}

function renderEvent(ev) {
  const sfx = ev.psAllIn ? ' and is all-in' : ''
  switch (ev.kind) {
    case 'fold':
      return `${ev.name}: folds`
    case 'check':
      return `${ev.name}: checks`
    case 'call':
      return `${ev.name}: calls ${fmtAmt(ev.put)}${sfx}`
    case 'bet':
      return `${ev.name}: bets ${fmtAmt(ev.to)}`
    default:
      return `${ev.name}: raises ${fmtAmt(ev.by)} to ${fmtAmt(ev.to)}${sfx}`
  }
}

function boardParts(hand) {
  const b = isObj(hand.boardCards) ? hand.boardCards : null
  if (!b) return null
  return {
    flop: Array.isArray(b.flop) ? b.flop.map(String) : [],
    turn: typeof b.turn === 'string' ? b.turn : null,
    river: typeof b.river === 'string' ? b.river : null,
  }
}

function buildStreetActions(hand, session) {
  const events = buildStreetEvents(hand, session)
  const board = boardParts(hand)
  let out = ''
  for (const street of STREETS) {
    const list = events[street]
    if (!list.length && street !== 'preflop') continue
    if (board) {
      if (street === 'flop' && board.flop.length) {
        out += `*** FLOP *** ${formatCards(board.flop)}\n`
      } else if (street === 'turn' && board.turn) {
        out += `*** TURN *** ${formatCards(board.flop)} [${convertCard(board.turn)}]\n`
      } else if (street === 'river' && board.river) {
        const so = [...board.flop, ...(board.turn != null ? [board.turn] : [])]
        out += `*** RIVER *** ${formatCards(so)} [${convertCard(board.river)}]\n`
      }
    }
    for (const ev of list) out += `${renderEvent(ev)}\n`
  }
  return trimRight(out)
}

// ── Uncalled bet / result ────────────────────────────────────────────

/** Uncalled bet of a hand that ended without showdown: { seat, amount } | null. */
export function computeUncalledBet(hand) {
  if (hand.reachedShowdown === true) return null
  const actions = getActions(hand)
  if (!actions.length) return null

  let lastStreet = null
  for (let i = actions.length - 1; i >= 0; i--) {
    if (isDealerBlindAction(actions[i].action)) continue
    lastStreet = typeof actions[i].street === 'string' ? actions[i].street.toLowerCase() : null
    break
  }
  if (lastStreet == null) return null

  const streetActions = actions.filter(
    (a) => (typeof a.street === 'string' ? a.street.toLowerCase() : null) === lastStreet && !isDealerBlindAction(a.action),
  )

  let aggSeat = null
  let aggTotal = 0
  const committed = new Map()
  for (const a of streetActions) {
    const seat = isInt(a.player) ? a.player : 0
    const type = lower(a.action)
    const amount = num(a.amount) ?? 0
    if (type === 'bet') {
      committed.set(seat, amount)
      aggSeat = seat
      aggTotal = amount
    } else if (type === 'raise') {
      if (lastStreet === 'preflop') {
        committed.set(seat, amount)
        aggSeat = seat
        aggTotal = amount
      } else {
        const max = committed.size ? Math.max(...committed.values()) : 0
        const newTotal = max + amount
        committed.set(seat, newTotal)
        aggSeat = seat
        aggTotal = newTotal
      }
    } else if (type === 'all-in') {
      committed.set(seat, (committed.get(seat) ?? 0) + amount)
      if (committed.get(seat) > aggTotal) {
        aggSeat = seat
        aggTotal = committed.get(seat)
      }
    } else if (type === 'call') {
      committed.set(seat, (committed.get(seat) ?? 0) + amount)
    }
  }
  if (aggSeat == null) return null

  let maxOther = 0
  for (const [seat, amt] of committed) {
    if (seat !== aggSeat && amt > maxOther) maxOther = amt
  }
  const uncalled = aggTotal - maxOther
  return uncalled > 0 ? { seat: aggSeat, amount: uncalled } : null
}

const intList = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'number') : [])

/** Chop shares for each winner seat: individualShares, sharePerWinner, even split. */
export function chopShares(hand, winners, pot) {
  const shares = isObj(hand.individualShares) ? hand.individualShares : {}
  const per = num(hand.sharePerWinner)
  return winners.map((seat) => {
    const key = String(seat)
    if (key in shares) return { seat, amount: Number(shares[key]) }
    return { seat, amount: per != null ? per : pot / winners.length }
  })
}

function buildResult(hand) {
  const names = getPlayerNames(hand)
  const pot = num(hand.potAmount) ?? 0
  const uncalled = computeUncalledBet(hand)
  let out = ''

  if (uncalled && uncalled.amount > 0) {
    const name = sanitizeName(names.get(uncalled.seat) ?? `Player ${uncalled.seat}`)
    out += `Uncalled bet (${fmtAmt(uncalled.amount)}) returned to ${name}\n`
  }

  if (hand.isChoppedPot === true) {
    for (const { seat, amount } of chopShares(hand, intList(hand.choppedWinners), pot)) {
      const name = sanitizeName(names.get(seat) ?? `Player ${seat}`)
      out += `${name} collected ${fmtAmt(amount)} from pot\n`
    }
  } else if (isInt(hand.winnerId)) {
    const name = sanitizeName(names.get(hand.winnerId) ?? `Player ${hand.winnerId}`)
    const collected = uncalled ? pot - uncalled.amount : pot
    out += `${name} collected ${fmtAmt(collected > 0 ? collected : pot)} from pot\n`
  }
  return trimRight(out)
}

/** Showdown cards as [seat, card1, card2] in source key order. */
export function showdownHands(hand) {
  const sd = hand.showdownData
  const pc = getAny(sd, 'playerCards')
  const out = []
  for (const [seatStr, cards] of entriesOf(pc)) {
    const seat = /^-?\d+$/.test(seatStr) ? parseInt(seatStr, 10) : null
    if (seat == null) continue
    const c1 = getAny(cards, 'card1')
    const c2 = getAny(cards, 'card2')
    if (typeof c1 === 'string' && typeof c2 === 'string' && c1 && c2) out.push([seat, c1, c2])
  }
  return out
}

function buildShowdown(hand) {
  if (hand.reachedShowdown !== true) return ''
  const names = getPlayerNames(hand)
  let out = '*** SHOW DOWN ***\n'
  for (const [seat, c1, c2] of showdownHands(hand)) {
    const name = sanitizeName(names.get(seat) ?? `Player ${seat}`)
    out += `${name}: shows [${convertCard(c1)} ${convertCard(c2)}]\n`
  }
  return trimRight(out)
}

// ── Summary ──────────────────────────────────────────────────────────

const capStreet = (s) => ({ flop: 'Flop', turn: 'Turn', river: 'River' })[s] ?? s

function buildSummary(hand, session) {
  const pot = num(hand.potAmount) ?? 0
  const names = getPlayerNames(hand)
  const blinds = findBlindSeats(hand, getActiveSeats(hand))
  const btn = isInt(hand.buttonPosition) ? hand.buttonPosition : 1
  const board = boardParts(hand)
  const reached = hand.reachedShowdown === true
  const winnerId = isInt(hand.winnerId) ? hand.winnerId : null
  const isChopped = hand.isChoppedPot === true
  const chopped = intList(hand.choppedWinners)
  const actions = getActions(hand)

  let out = '*** SUMMARY ***\n'
  out += `Total pot ${fmtAmt(pot)} | Rake 0\n`
  if (board) {
    const all = [...board.flop, ...(board.turn ? [board.turn] : []), ...(board.river ? [board.river] : [])]
    if (all.length) out += `Board ${formatCards(all)}\n`
  }

  const shares = isChopped ? chopShares(hand, chopped, pot) : []
  const seats = [...names.keys()].sort((a, b) => a - b)
  for (const seat of seats) {
    const name = sanitizeName(names.get(seat) ?? `Player ${seat}`)
    let pos = ''
    if (seat === btn) pos = ' (button)'
    else if (seat === blinds.sb) pos = ' (small blind)'
    else if (seat === blinds.bb) pos = ' (big blind)'

    const isWinner = isChopped ? chopped.includes(seat) : seat === winnerId
    if (isWinner) {
      const collected = isChopped ? shares.find((s) => s.seat === seat).amount : pot
      out += `Seat ${seat}: ${name}${pos} collected (${fmtAmt(collected)})\n`
      continue
    }
    const fold = actions.find((a) => (isInt(a.player) ? a.player : 0) === seat && lower(a.action) === 'fold')
    if (fold) {
      const foldStreet = (typeof fold.street === 'string' ? fold.street.toLowerCase() : null) ?? 'preflop'
      const voluntary = actions.some(
        (a) =>
          (isInt(a.player) ? a.player : 0) === seat &&
          !isDealerBlindAction(a.action) &&
          ['call', 'bet', 'raise', 'all-in'].includes(lower(a.action)),
      )
      if (foldStreet === 'preflop') {
        if (!voluntary && seat !== blinds.sb && seat !== blinds.bb) {
          out += `Seat ${seat}: ${name}${pos} folded before Flop (didn't bet)\n`
        } else {
          out += `Seat ${seat}: ${name}${pos} folded before Flop\n`
        }
      } else {
        out += `Seat ${seat}: ${name}${pos} folded on the ${capStreet(foldStreet)}\n`
      }
    } else {
      out += `Seat ${seat}: ${name}${pos} mucked\n`
    }
  }
  return trimRight(out)
}

// ── Public API ───────────────────────────────────────────────────────

/** One hand as PokerStars text. '' for non-full hands or hands without names. */
export function exportHand(hand, session = {}) {
  if (!isAnalyzable(hand)) return ''
  if (getPlayerNames(hand).size === 0) return ''
  const stacks = getStartingStacks(hand, session)
  const sections = [
    buildHeader(hand, session),
    buildTableLine(hand, session),
    buildSeatLines(hand, stacks),
    buildBlindLines(hand, session),
    buildHoleCards(hand),
    buildStreetActions(hand, session),
  ]
  const showdown = buildShowdown(hand)
  if (showdown) sections.push(showdown)
  sections.push(buildResult(hand))
  sections.push(buildSummary(hand, session))
  return sections.join('\n')
}

/** Hands sorted by hand number, joined with blank lines (3 newlines, as Dart). */
export function exportSession(session, hands) {
  const sorted = [...hands].sort((a, b) => (a.handNumber ?? 0) - (b.handNumber ?? 0))
  return sorted
    .map((h) => exportHand(h, session))
    .filter((b) => b !== '')
    .join('\n\n\n')
}

// ── Shared reading model for the other formats ──────────────────────

/**
 * Normalized read of a full hand, shared by OHH / PHH / solver exporters.
 * Returns null for hands that are not exportable.
 *
 * players: seat order starting at the small blind (PHH order).
 * ante:    per-player ante (BB ante spread over the players, as PokerStars).
 * unknownStack: seats that never acted have no stack data; `startStack` falls
 *   back to the biggest known stack (or 100 bb) so the hand stays loadable.
 */
export function readHand(hand, session = {}) {
  if (!isAnalyzable(hand) || getPlayerNames(hand).size === 0) return null
  const names = getPlayerNames(hand)
  const seatsAsc = getActiveSeats(hand)
  const blinds = findBlindSeats(hand, seatsAsc)
  // Dead small blind (blinds.sb === 0): nobody posts, so the SB amount is 0.
  const sb = blinds.sb === 0 ? 0 : blindValue(hand, session, 'smallBlind')
  const bb = blindValue(hand, session, 'bigBlind')
  const hasBBante = session?.hasBBante === true
  const ante = hasBBante && seatsAsc.length > 0 ? bb / seatsAsc.length : 0
  const known = getStartingStacks(hand, session)
  const knownMax = known.size ? Math.max(...known.values()) : 100 * bb
  const heroSeat = isInt(hand.heroSeatNumber) && names.has(hand.heroSeatNumber) ? hand.heroSeatNumber : null
  const hole = isObj(hand.ourHoleCards) ? hand.ourHoleCards : null
  const heroCards =
    hole && typeof hole.card1 === 'string' && typeof hole.card2 === 'string' && hole.card1 && hole.card2
      ? [convertCard(hole.card1), convertCard(hole.card2)]
      : null

  // Order from the small blind clockwise (from the BB on a dead small blind).
  const sbIdx = seatsAsc.indexOf(blinds.sb === 0 ? blinds.bb : blinds.sb)
  const order = sbIdx === -1 ? seatsAsc : [...seatsAsc.slice(sbIdx), ...seatsAsc.slice(0, sbIdx)]

  const players = order.map((seat) => ({
    seat,
    name: names.get(seat),
    isHero: seat === heroSeat,
    stackKnown: known.has(seat),
    startStack: known.get(seat) ?? knownMax,
    reportedStack: known.get(seat) ?? 0,
  }))

  const b = boardParts(hand)
  const board = b
    ? {
        flop: b.flop.map(convertCard),
        turn: b.turn ? convertCard(b.turn) : null,
        river: b.river ? convertCard(b.river) : null,
      }
    : { flop: [], turn: null, river: null }

  const uncalled = computeUncalledBet(hand)
  const pot = num(hand.potAmount) ?? 0
  const chopped = hand.isChoppedPot === true
  const winners = chopped
    ? chopShares(hand, intList(hand.choppedWinners), pot)
    : isInt(hand.winnerId)
      ? [{ seat: hand.winnerId, amount: uncalled && pot - uncalled.amount > 0 ? pot - uncalled.amount : pot }]
      : []

  const sessionId = getSessionId(hand, session)
  return {
    handNumber: hand.handNumber ?? 1,
    handId: generateHandId(sessionId, hand.handNumber ?? 1),
    sessionId,
    tournament: isTournament(hand, session),
    tableSize: tableSizeOf(hand),
    button: isInt(hand.buttonPosition) ? hand.buttonPosition : 1,
    sbSeat: blinds.sb,
    bbSeat: blinds.bb,
    sb,
    bb,
    ante,
    hasBBante,
    players,
    heroSeat,
    heroCards,
    positions: positionsBySeat(hand),
    events: buildStreetEvents(hand, session),
    board,
    start: parseStart(hand),
    reachedShowdown: hand.reachedShowdown === true,
    showdown: showdownHands(hand).map(([seat, c1, c2]) => ({ seat, cards: [convertCard(c1), convertCard(c2)] })),
    uncalled,
    potAmount: pot,
    chopped,
    winners,
  }
}

/** seat -> position label (UTG, BTN, ...) from the logged playerPosition. */
function positionsBySeat(hand) {
  const m = new Map()
  for (const a of getActions(hand)) {
    const seat = isInt(a.player) ? a.player : 0
    if (seat && typeof a.playerPosition === 'string' && a.playerPosition && !m.has(seat)) {
      m.set(seat, a.playerPosition)
    }
  }
  return m
}

/** UTC 'YYYY-MM-DDTHH:MM:SSZ' for the hand start. */
export function startIsoUtc(h) {
  return h.start.date.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

/** [y, mo, d, h, mi, s] of the hand start as the PokerStars header shows it. */
export const startComponents = (h) => startParts(h.start)
