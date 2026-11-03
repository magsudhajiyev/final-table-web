import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { detectPlayStyle, aggressionFactor, styleAbbreviation } from '../playStyle.js'
import { headlineStats, positionBreakdown, financials } from '../statsModel.js'
import { computeFromHands, filterItems } from '../handsStats.js'
import { cellClass, cellBackground, visibleSegments, toggleAction, visibleForScenario, buildEntries, aggregate, DEFAULT_VISIBLE } from '../rangeModel.js'
import { buildLeakReport } from '../leakModel.js'

const dir = join(dirname(fileURLToPath(import.meta.url)), '../../core/__fixtures__/hands')
const items = readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('_')).map((f) => {
  const hand = JSON.parse(readFileSync(join(dir, f), 'utf8'))
  return { sessionId: hand.sessionId || f, session: { isCash: hand.gameType !== 'tournament', start: new Date('2025-03-01T18:00:00Z'), bigBlind: hand.bigBlind }, hand }
})

describe('playStyle', () => {
  it('Unknown under 50 hands and for zero stats', () => {
    expect(detectPlayStyle({ vpip: 30, pfr: 20, threeBet: 8, af: 3, handsPlayed: 20 }).style).toBe('Unknown')
    expect(detectPlayStyle({ vpip: 0, pfr: 0, threeBet: 0, af: 0, handsPlayed: 100 }).style).toBe('Unknown')
  })
  it('named branches', () => {
    expect(detectPlayStyle({ vpip: 45, pfr: 30, threeBet: 14, af: 4.5, handsPlayed: 100 }).style).toBe('Maniac')
    expect(detectPlayStyle({ vpip: 30, pfr: 5, threeBet: 1, af: 0.5, handsPlayed: 100 }).style).toBe('Calling Station')
    expect(detectPlayStyle({ vpip: 12, pfr: 9, threeBet: 3, af: 1.5, handsPlayed: 100 }).style).toBe('Nit')
    expect(detectPlayStyle({ vpip: 18, pfr: 15, threeBet: 8, af: 3, handsPlayed: 100 }).style).toBe('TAG')
    expect(detectPlayStyle({ vpip: 24, pfr: 19.5, threeBet: 8, af: 3, handsPlayed: 100 }).style).toBe('Balanced')
  })
  it('never Unknown with a full sample (coarse quadrant sweep)', () => {
    for (let v = 1; v <= 80; v += 3) for (let p = 0; p <= v; p += 3) for (const af of [0, 0.5, 1, 2, 3, 5]) {
      expect(detectPlayStyle({ vpip: v, pfr: p, threeBet: 4, af, handsPlayed: 200 }).style).not.toBe('Unknown')
    }
    // the app's documented hole: VPIP 28.4 / PFR 18.9 / AF 2.0
    expect(detectPlayStyle({ vpip: 28.4, pfr: 18.9, threeBet: 5, af: 2, handsPlayed: 762 }).style).toBe('LAG')
  })
  it('AF and abbreviation', () => {
    expect(aggressionFactor({ pfrCount: 10, vpipCount: 30 })).toBe(0.5)
    expect(aggressionFactor({ pfrCount: 10, vpipCount: 10 })).toBe(5)
    expect(styleAbbreviation('Balanced')).toBe('SOLID')
  })
})

describe('statsModel', () => {
  const s = { totalHands: 120, walksCount: 20, handsPlayed: 40, vpipCount: 25, pfrCount: 10, threeBetCount: 2, threeBetOpportunity: 0, wonHands: 10,
    positionHandsPlayed: { BTN: 10, UTG: 20, BB: 5 }, positionVpipCount: { BTN: 5 }, positionPfrCount: { BTN: 2 } }
  it('headline formulas', () => {
    const h = headlineStats(s)
    expect(h.vpip).toBe(25); expect(h.pfr).toBe(10)
    expect(h.threeBet).toBeNull() // no opportunities -> N/A
    expect(h.winRate).toBe(25)
  })
  it('positions ordered, percentages per dealt hands', () => {
    const p = positionBreakdown(s)
    expect(p.map((x) => x.pos)).toEqual(['UTG', 'BTN', 'BB'])
    expect(p[1].vpip).toBe(50)
  })
  it('financials: cash, tournament, old data skipped, hourly >=60min', () => {
    const f = financials([
      { gameType: 'cash', buyInAmount: 100, amount: 50, durationMinutes: 120 },
      { gameType: 'cash', amount: 999 }, // no buyIn -> skipped
      { gameType: 'tournament', buyInAmount: 50, amount: -50, prizeWon: 0, finishedPlace: 20, fieldSize: 100, durationMinutes: 30 },
      { gameType: 'tournament', buyInAmount: 50, amount: 150, prizeWon: 200, finishedPlace: 3, fieldSize: 60, durationMinutes: 90 },
    ])
    expect(f.general.sessions).toBe(3); expect(f.general.net).toBe(150); expect(f.general.cashOut).toBe(350)
    expect(f.cash.cashOut).toBe(150); expect(f.cash.hourly).toBe(25)
    expect(f.tournament.itm).toBe(50); expect(f.tournament.roi).toBe(100)
    expect(f.tournament.bestFinish).toBe(3); expect(f.tournament.finalTables).toBe(1)
    expect(f.tournament.avgFinish).toBe(11.5); expect(f.tournament.avgFieldSize).toBe(80)
    expect(f.tournament.hourly).toBe(100 / 2)
  })
})

describe('corpus', () => {
  it('handsStats computes and filters', () => {
    const r = computeFromHands(items)
    expect(r.hands).toBeGreaterThan(10)
    expect(r.vpip).toBeGreaterThanOrEqual(0)
    expect(filterItems(items, { gameType: 'tournament' }).length).toBeLessThan(items.length)
    expect(filterItems(items, { from: '2030-01-01' })).toHaveLength(0)
  })
  it('range model', () => {
    expect(cellClass(0, 0)).toBe('AA'); expect(cellClass(0, 1)).toBe('AKs'); expect(cellClass(1, 0)).toBe('AKo')
    const entries = buildEntries(items, 'u')
    expect(entries.length).toBeGreaterThan(5)
    const agg = aggregate(entries, 'cash', {})
    expect(Object.keys(agg).length).toBeGreaterThan(3)
  })
  it('visible actions: all-in/check hidden by default, fixed order, min one', () => {
    const agg = { allIn: 1, raise: 2, call: 1, check: 3, fold: 4, total: 11 }
    expect(visibleSegments(agg, DEFAULT_VISIBLE).map((s) => s.action)).toEqual(['raise', 'call', 'fold'])
    expect(visibleSegments(agg, ['allin', 'fold']).map((s) => s.action)).toEqual(['allin', 'fold'])
    expect(cellBackground({ allIn: 0, raise: 1, call: 0, check: 0, fold: 1 }, DEFAULT_VISIBLE)).toContain('50.00%')
    expect(cellBackground({ allIn: 1, raise: 0, call: 0, check: 0, fold: 0 }, DEFAULT_VISIBLE)).toBeNull()
    expect(toggleAction(['fold'], 'fold')).toEqual(['fold'])
    expect(toggleAction(['raise', 'fold'], 'call')).toEqual(['raise', 'fold', 'call'])
    expect(visibleForScenario('rfi')).toEqual(['raise', 'fold'])
  })
  it('leak report builds with hand links', () => {
    const { report, handLinks } = buildLeakReport(items)
    expect(report.handsAnalyzed).toBeGreaterThan(5)
    expect(handLinks.size).toBeGreaterThan(5)
    for (const f of report.findings) for (const ex of f.examples) expect(handLinks.has(ex.ref)).toBe(true)
  })
})

import { heroDelta } from '../handsStats.js'
import { groupFindings } from '../pages/Leaks.jsx'

describe('heroDelta mirrors hand_stats_plan.dart', () => {
  const base = { heroSeatNumber: 1, heroPositionName: 'BTN' }
  it('all-in jam counts as VPIP and PFR; blind post alone does not', () => {
    const jam = heroDelta({ ...base, actions: [{ player: 1, action: 'all-in', street: 'preflop', amount: 100 }, { player: 2, action: 'fold', street: 'preflop' }] })
    expect(jam.vpip && jam.pfr && jam.played).toBe(true)
    const blind = heroDelta({ ...base, actions: [{ player: 1, action: 'small blind', street: 'preflop', amount: 1 }, { player: 1, action: 'fold', street: 'preflop' }] })
    expect(blind.vpip).toBe(false)
  })
  it('a call counts as VPIP but not PFR; a check is played but not VPIP', () => {
    const c = heroDelta({ ...base, actions: [{ player: 1, action: 'call', street: 'preflop', amount: 2 }] })
    expect(c.vpip).toBe(true); expect(c.pfr).toBe(false)
    const ch = heroDelta({ ...base, actions: [{ player: 1, action: 'check', street: 'preflop' }] })
    expect(ch.played).toBe(true); expect(ch.vpip).toBe(false)
  })
  it('skips hands without hero seat or position', () => {
    expect(heroDelta({ heroSeatNumber: 1, actions: [{ player: 1, action: 'fold', street: 'preflop' }] })).toBeNull()
  })
})

describe('groupFindings', () => {
  const mk = (id, o = {}) => ({ id, isLeak: false, severity: 0, slices: [], examples: [], ...o })
  it('folds slice children into their parent and keeps parents only', () => {
    const fs = [mk('river_overfold', { isLeak: true, severity: 0.6 }), mk('river_overfold@BB', { isLeak: true, severity: 0.8 }), mk('river_overfold@MP'), mk('wtsd')]
    const g = groupFindings(fs)
    expect(g.map((x) => x.parent.id)).toEqual(['river_overfold', 'wtsd'])
    expect(g[0].severity).toBe(0.8)
    expect(g[1].isLeak).toBe(false)
  })
  it('a healthy parent with a leaky slice becomes a leak card led by the slice', () => {
    const g = groupFindings([mk('flop_overfold'), mk('flop_overfold@wet boards', { isLeak: true, severity: 0.5 })])
    expect(g[0].isLeak).toBe(true); expect(g[0].lead.id).toBe('flop_overfold@wet boards')
  })
})

import { buildShape } from '../leakModel.js'
import { presetFromSearch } from '../pages/Range.jsx'

describe('range shape wiring', () => {
  it('builds a report per position from loaded hands', () => {
    const many = []
    for (let k = 0; k < 10; k++) items.forEach((it, i) => many.push({ ...it, sessionId: `${it.sessionId}_${k}`, hand: { ...it.hand, sessionId: `${it.sessionId}_${k}`, handNumber: i + 1 } }))
    const shape = buildShape(many, 'u')
    expect(shape.positions.map((p) => p.posGroup)).toEqual(['EP', 'MP', 'CO', 'BTN', 'SB'])
    for (const p of shape.positions) {
      expect(Object.keys(p.cellKinds)).toHaveLength(169)
      expect(p.sufficient).toBe(p.sampledSpots >= 20)
    }
    expect(buildShape([], 'u').positions.every((p) => p.sampledSpots === 0 && !p.sufficient)).toBe(true)
  })
  it('range deep link preset', () => {
    expect(presetFromSearch('?pos=BTN&scenario=rfi')).toEqual({ posGroup: 'BTN', scenario: 'rfi' })
    expect(presetFromSearch('?pos=XX&scenario=zzz')).toEqual({ posGroup: null, scenario: null })
  })
})
