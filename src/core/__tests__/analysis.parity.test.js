// Parity tests: JS analysis port vs goldens generated from Dart
// (poker_friend_app/test/web_parity). Numbers compare numerically; text exactly.
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { handStats } from '../statsCalculator.js'
import { extract, completenessOf } from '../leakExtractor.js'
import { analyze } from '../leakEngine.js'
import { classifyFlop, label as texLabel } from '../boardTexture.js'
import { classify as classifyStrength, label as strLabel } from '../flopStrength.js'
import {
  canonicalHandClass, positionGroup, derivePreflopLine, heroStackBB,
  entryFromHand, aggregateByHandClass,
} from '../rangeGrid.js'

const dir = resolve(dirname(fileURLToPath(import.meta.url)), '../__fixtures__')
const load = (sub, f) => JSON.parse(readFileSync(resolve(dir, sub, f), 'utf8'))
const ids = readdirSync(resolve(dir, 'hands')).filter((f) => f.endsWith('.json')).sort()
const sessions = Object.fromEntries(
  readdirSync(resolve(dir, 'sessions')).filter((f) => f.endsWith('.json'))
    .map((f) => [f.replace('.json', ''), load('sessions', f)]),
)
const corpus = load('expected', '_corpus.json')
const hands = ids.map((f) => load('hands', f))
const USER = 'parity-user'

describe('hand goldens', () => {
  for (const f of ids) {
    const hand = load('hands', f)
    const exp = load('expected', f)
    const ref = `${hand.sessionId}:${hand.handNumber}`
    describe(exp.id, () => {
      it('completeness', () => expect(completenessOf(hand)).toBe(exp.completeness))
      it('stats', () => expect(handStats(hand)).toEqual(exp.stats))
      it('leakFacts', () => expect(extract(hand, { ref })).toEqual(exp.leakFacts))
      it('rangeEntry', () => {
        expect(entryFromHand(hand, sessions[hand.sessionId], { userId: USER })).toEqual(exp.rangeEntry)
      })
      it('rangeLine', () => {
        if (hand.heroSeatNumber == null) return expect(exp.rangeLine).toBeNull()
        const a = hand.actions
        const r = derivePreflopLine(a, hand.heroSeatNumber)
        expect({ ...r, heroStackBB: heroStackBB(a, hand.heroSeatNumber, hand.bigBlind ?? 0) })
          .toEqual(exp.rangeLine)
      })
    })
  }
})

describe('corpus goldens', () => {
  it('hand ids', () => expect(hands.map((h) => h.id)).toEqual(corpus.handIds))

  for (const m of corpus.leakMultiplicities) {
    it(`leak analysis x${m}`, () => {
      const facts = []
      for (let k = 0; k < m; k++) {
        for (const h of hands) {
          const x = extract(h, { ref: `${h.sessionId}:${h.handNumber}#${k}` })
          if (x) facts.push(x)
        }
      }
      expect(analyze(facts)).toEqual(corpus.leakAnalyses[`x${m}`])
    })
  }

  it('range grid aggregates', () => {
    const entries = hands
      .map((h) => entryFromHand(h, sessions[h.sessionId], { userId: USER }))
      .filter(Boolean)
    const g = corpus.rangeGrid
    expect(entries.length).toBe(g.entriesIndexed)
    expect(aggregateByHandClass(entries, 'cash')).toEqual(g.cash)
    expect(aggregateByHandClass(entries, 'tournament')).toEqual(g.tournament)
    expect(aggregateByHandClass(entries, 'cash', { scenario: 'rfi' })).toEqual(g.cashRfi)
    expect(aggregateByHandClass(entries, 'cash', { scenario: 'vs_raise' })).toEqual(g.cashVsRaise)
    expect(aggregateByHandClass(entries, 'cash', { posGroup: 'BTN' })).toEqual(g.cashBtn)
    expect(aggregateByHandClass(entries, 'cash', { posGroup: 'BB' })).toEqual(g.cashBb)
    expect(aggregateByHandClass(entries, 'cash', { stackBucket: 'veryDeep' })).toEqual(g.cashDeep)
    expect(aggregateByHandClass(entries, 'tournament', { stackBucket: 'short' })).toEqual(g.tournamentShort)
  })
})

describe('function cases', () => {
  const fc = corpus.functionCases
  it('canonicalHandClass', () => {
    for (const c of fc.canonicalHandClass) {
      expect(canonicalHandClass({ card1: c.card1, card2: c.card2 }), JSON.stringify(c)).toBe(c.result)
    }
  })
  it('positionGroup', () => {
    for (const c of fc.positionGroup) expect(positionGroup(c.position), c.position).toBe(c.result)
  })
  it('classifyFlop', () => {
    for (const c of fc.classifyFlop) {
      const r = classifyFlop(c.flop)
      expect(r, JSON.stringify(c)).toBe(c.result)
      expect(r == null ? null : texLabel(r)).toBe(c.label)
    }
  })
  it('flopStrength', () => {
    for (const c of fc.flopStrength) {
      const r = classifyStrength(c.holeCards, c.flop)
      expect(r, JSON.stringify(c)).toBe(c.result)
      expect(r == null ? null : strLabel(r)).toBe(c.label)
    }
  })
  it('heroStackBB', () => {
    for (const c of fc.heroStackBB) {
      expect(heroStackBB(c.actions, c.heroSeat, c.bigBlind), JSON.stringify(c)).toBe(c.result)
    }
  })
  it('derivePreflopLine', () => {
    for (const c of fc.derivePreflopLine) {
      expect(derivePreflopLine(c.actions, c.heroSeat), JSON.stringify(c)).toEqual({
        primaryAction: c.primaryAction, line: c.line, scenario: c.scenario,
      })
    }
  })
})
