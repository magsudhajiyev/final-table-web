import { describe, it, expect } from 'vitest'
import { readHand, isAnalyzable } from '../pokerstars.js'
import { handToOhh, exportOhh } from '../ohh.js'
import { handToPhh, exportPhhs } from '../phh.js'
import { handToSolverSpot, exportSolverSpots, potsByStreet } from '../solverSpot.js'
import { loadHands, loadSessions } from './fixtures.js'

const hands = loadHands()
const sessions = loadSessions()
const full = hands.filter(isAnalyzable)
const sessionOf = (h) => sessions[h.sessionId]
const near = (a, b, tol = 0.05) => Math.abs(a - b) <= tol

// ── OHH ──────────────────────────────────────────────────────────────

describe('OHH', () => {
  it('skips hands that are not full', () => {
    const skipped = hands.filter((h) => !isAnalyzable(h))
    expect(skipped.length).toBeGreaterThan(0)
    for (const h of skipped) expect(handToOhh(h, sessionOf(h))).toBeNull()
  })

  for (const hand of full) {
    describe(hand.id, () => {
      const o = handToOhh(hand, sessionOf(hand)).ohh
      const ids = new Set(o.players.map((p) => p.id))

      it('has the required top level fields', () => {
        expect(o.spec_version).toBe('1.4.6')
        expect(o.game_type).toBe('Holdem')
        expect(o.bet_limit.bet_type).toBe('NL')
        expect(o.start_date_utc).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/)
        expect(o.dealer_seat).toBe(hand.buttonPosition)
        expect(o.table_size).toBeGreaterThanOrEqual(o.players.length)
        expect(o.players.every((p) => p.seat >= 1 && p.seat <= o.table_size)).toBe(true)
        expect(Boolean(o.tournament)).toBe(hand.gameType === 'tournament')
        if (hand.heroSeatNumber != null) expect(ids.has(o.hero_player_id)).toBe(true)
      })

      it('has ordered rounds and numbered actions with known players', () => {
        expect(o.rounds[0].street).toBe('Preflop')
        o.rounds.forEach((r, i) => {
          expect(r.id).toBe(i)
          r.actions.forEach((a, j) => {
            expect(a.action_number).toBe(j + 1)
            expect(ids.has(a.player_id)).toBe(true)
          })
        })
        const names = o.rounds.map((r) => r.street)
        const order = ['Preflop', 'Flop', 'Turn', 'River', 'Showdown']
        expect(names.map((n) => order.indexOf(n))).toEqual([...names.map((n) => order.indexOf(n))].sort((a, b) => a - b))
      })

      it('conserves chips: posts + actions - uncalled = pot = wins', () => {
        const money = new Set(['Post Ante', 'Post SB', 'Post BB', 'Bet', 'Raise', 'Call'])
        let put = 0
        for (const r of o.rounds) for (const a of r.actions) if (money.has(a.action)) put += a.amount
        const r = readHand(hand, sessionOf(hand))
        const pot = o.pots[0]
        expect(near(put - (r.uncalled?.amount ?? 0), pot.amount)).toBe(true)
        expect(near(pot.player_wins.reduce((s, w) => s + w.win_amount, 0), pot.amount)).toBe(true)
        expect(near(pot.amount, hand.potAmount - (r.uncalled?.amount ?? 0))).toBe(true)
      })

      it('keeps board cards in rounds', () => {
        const cards = o.rounds.filter((x) => ['Flop', 'Turn', 'River'].includes(x.street)).flatMap((x) => x.cards)
        const b = hand.boardCards ?? {}
        const expected = [...(b.flop ?? []), ...(b.turn ? [b.turn] : []), ...(b.river ? [b.river] : [])]
        expect(cards.length).toBe(expected.length)
        for (const c of cards) expect(c).toMatch(/^[2-9TJQKA][shdc]$/)
      })
    })
  }

  it('writes one JSON object per hand, separated by a blank line', () => {
    const hs = full.filter((h) => h.sessionId === 'cash_6max')
    const text = exportOhh(hs, sessions.cash_6max)
    const parts = text.split('\n\n')
    expect(parts.length).toBe(hs.length)
    for (const p of parts) expect(JSON.parse(p).ohh.spec_version).toBe('1.4.6')
  })

  it('marks an all-in raise and a call all-in', () => {
    const h = hands.find((x) => x.id === 'cash_hero_4bet_allin_runout_win')
    const flat = handToOhh(h, sessionOf(h)).ohh.rounds.flatMap((r) => r.actions)
    expect(flat.some((a) => a.is_allin)).toBe(true)
  })

  it('tournament hands carry tournament_info', () => {
    const h = hands.find((x) => x.id === 'tourn_chop_all_in')
    const o = handToOhh(h, sessionOf(h)).ohh
    expect(o.tournament).toBe(true)
    expect(o.tournament_info.type).toBe('MTT')
  })

  it('spreads a BB ante as a Post Ante for every player', () => {
    const h = hands.find((x) => x.id === 'bbante_open_cbet')
    const o = handToOhh(h, sessionOf(h)).ohh
    const antes = o.rounds[0].actions.filter((a) => a.action === 'Post Ante')
    expect(antes.length).toBe(o.players.length)
    expect(o.ante_amount).toBeCloseTo(200 / 6, 2)
  })
})

// ── PHH ──────────────────────────────────────────────────────────────

/** Tiny reader for the subset of TOML the exporter writes. */
function parsePhh(text) {
  const out = {}
  const re = /^(\w+) = (\[[^\n]*\]|\[\n[\s\S]*?\n\]|[^\n]+)$/gm
  let m
  while ((m = re.exec(text))) {
    const raw = m[2]
    out[m[1]] = raw.startsWith('[') ? JSON.parse(raw.replace(/,\s*\]$/, ']')) : JSON.parse(raw)
  }
  return out
}

/** Replays PHH tokens with PokerKit-like betting rules; returns the total pot. */
function replayPhh(p) {
  const n = p.players.length
  const stack = [...p.starting_stacks]
  let total = 0
  const take = (i, x) => {
    const put = Math.min(x, stack[i])
    stack[i] -= put
    total += put
    return put
  }
  p.antes.forEach((a, i) => take(i, a))
  let committed = p.blinds_or_straddles.map((b, i) => take(i, b))
  let level = Math.max(...committed)
  for (const t of p.actions) {
    const w = t.split(' ')
    if (w[0] === 'd' && w[1] === 'db') {
      committed = new Array(n).fill(0)
      level = 0
    } else if (w[0] !== 'd' && w[1] !== 'sm') {
      const i = parseInt(w[0].slice(1), 10) - 1
      if (w[1] === 'cc') committed[i] += take(i, level - committed[i])
      else if (w[1] === 'cbr') {
        const to = Number(w[2])
        committed[i] += take(i, to - committed[i])
        level = Math.max(level, to)
      }
    }
  }
  return { total, stack }
}

describe('PHH', () => {
  it('skips hands that are not full', () => {
    for (const h of hands.filter((x) => !isAnalyzable(x))) expect(handToPhh(h, sessionOf(h))).toBe('')
  })

  for (const hand of full) {
    describe(hand.id, () => {
      const text = handToPhh(hand, sessionOf(hand))
      const p = parsePhh(text)
      const r = readHand(hand, sessionOf(hand))

      it('has aligned per-player arrays and a no-limit variant', () => {
        expect(p.variant).toBe('NT')
        const n = r.players.length
        for (const k of ['antes', 'blinds_or_straddles', 'starting_stacks', 'players', 'seats']) {
          expect(p[k].length).toBe(n)
        }
        expect(p.min_bet).toBe(r.bb)
      })

      it('lists players from the small blind: p1 = SB, p2 = BB', () => {
        if (r.sbSeat === 0) {
          // Dead small blind: the list starts at the BB, nobody posts the SB.
          expect(r.players[0].seat).toBe(r.bbSeat)
          expect(p.blinds_or_straddles[0]).toBe(r.bb)
          expect(p.blinds_or_straddles.slice(1).every((b) => b === 0)).toBe(true)
          return
        }
        expect(r.players[0].seat).toBe(r.sbSeat)
        if (r.players.length > 1) expect(r.players[1].seat).toBe(r.bbSeat)
        expect(p.blinds_or_straddles[0]).toBe(r.sb)
        expect(p.blinds_or_straddles[1]).toBe(r.bb)
        expect(p.blinds_or_straddles.slice(2).every((b) => b === 0)).toBe(true)
      })

      it('deals every hole card first, hero cards only for the hero', () => {
        const n = p.players.length
        p.actions.slice(0, n).forEach((t, i) => {
          expect(t.startsWith(`d dh p${i + 1} `)).toBe(true)
          const cards = t.split(' ')[3]
          expect(cards === '????' || r.players[i].isHero).toBe(true)
        })
      })

      it('replays to the logged pot without negative stacks', () => {
        const { total, stack } = replayPhh(p)
        const unc = r.uncalled?.amount ?? 0
        expect(near(total, hand.potAmount)).toBe(true)
        expect(near(total - unc, hand.potAmount - unc)).toBe(true)
        expect(stack.every((s) => s > -0.01)).toBe(true)
      })
    })
  }

  it('deals the board with d db', () => {
    const h = hands.find((x) => x.id === 'cash_hero_open_calls_3bet_showdown_win')
    const p = parsePhh(handToPhh(h, sessionOf(h)))
    expect(p.actions.filter((t) => t.startsWith('d db '))).toEqual(['d db Qd7c2h', 'd db 9s', 'd db 3d'])
  })

  it('writes a phhs document with a table per hand', () => {
    const hs = full.filter((h) => h.sessionId === 'cash_6max')
    const text = exportPhhs(hs, sessions.cash_6max)
    expect(text.match(/^\[\d+\]$/gm)).toEqual(hs.map((_, i) => `[${i + 1}]`))
  })
})

// ── Solver spot ──────────────────────────────────────────────────────

describe('solver spot', () => {
  it('skips hands that are not full', () => {
    for (const h of hands.filter((x) => !isAnalyzable(x))) expect(handToSolverSpot(h, sessionOf(h))).toBe('')
  })

  it('describes a 3bet pot street by street', () => {
    const h = hands.find((x) => x.id === 'cash_hero_open_calls_3bet_showdown_win')
    expect(handToSolverSpot(h, sessionOf(h))).toMatchInlineSnapshot(`
      "Spot: Final Table hand #9
      Format: Cash NLHE, 6-max table, 6 players dealt, blinds 1/2
      Positions: SB, BB, UTG, HJ (Hero), CO, BTN
      Effective stack: 100bb
      Players left at the flop: 2 (HJ, BTN)
      Preflop line: HJ open 3bb, BTN 3bet 10bb, HJ call
      Pot on the flop: 21.5bb
      Board: Qd 7c 2h | 9s | 3d
      Hero: HJ holding QsQh
      Flop Qd 7c 2h (pot 21.5bb): HJ checks, BTN bets 7.5bb (35% pot), HJ calls 7.5bb
      Turn 9s (pot 36.5bb): HJ checks, BTN checks
      River 3d (pot 36.5bb): HJ checks, BTN bets 15bb (41% pot), HJ calls 15bb"
    `)
  })

  it('handles a walk and a hand that ends preflop', () => {
    const w = hands.find((x) => x.id === 'cash_walk_hero_bb')
    expect(handToSolverSpot(w, sessionOf(w))).toContain('Hand ended preflop')
    expect(handToSolverSpot(w, sessionOf(w))).toContain('Preflop line: ')
  })

  it('labels limps and iso-raises', () => {
    const h = hands.find((x) => x.id === 'cash_limp_then_fold_to_raise')
    const line = handToSolverSpot(h, sessionOf(h)).split('\n').find((l) => l.startsWith('Preflop line'))
    expect(line).toMatch(/limp/)
    expect(line).toMatch(/iso-raise/)
  })

  for (const hand of full) {
    it(`${hand.id}: pot on the flop equals preflop chips (no uncalled)`, () => {
      const r = readHand(hand, sessionOf(hand))
      const starts = potsByStreet(r)
      if (r.events.flop.length === 0) return
      let chips = r.sb + r.bb + r.ante * r.players.length
      for (const e of r.events.preflop) chips += e.put
      expect(near(starts.flop, chips)).toBe(true)
      expect(starts.turn).toBeGreaterThanOrEqual(starts.flop)
      expect(starts.river).toBeGreaterThanOrEqual(starts.turn)
    })

    it(`${hand.id}: stack consistency with logged stacks`, () => {
      const r = readHand(hand, sessionOf(hand))
      const last = new Map()
      for (const street of ['preflop', 'flop', 'turn', 'river']) {
        for (const ev of r.events[street]) {
          if (ev.stackBefore == null) continue
          const prev = last.get(ev.seat)
          if (prev) expect(near(ev.stackBefore, prev.stackBefore - prev.put, 0.011)).toBe(true)
          last.set(ev.seat, ev)
        }
      }
    })
  }

  it('joins many hands with a divider', () => {
    const hs = full.filter((h) => h.sessionId === 'cash_hu')
    expect(exportSolverSpots(hs, sessions.cash_hu).split('----------------------------------------').length).toBe(hs.length)
  })
})
