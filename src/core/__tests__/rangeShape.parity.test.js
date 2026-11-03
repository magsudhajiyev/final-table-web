// Parity: range shape + baseline charts vs Dart goldens (_rangeShape.json, baseline_charts.json).
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { entryFromHand } from '../rangeGrid.js'
import {
  analyzePosition, classifyCell, generate, POSITIONS,
  MIN_POSITION_SPOTS, MIN_CELL_SPOTS, CELL_DEVIATION_FREQ, MAX_CELLS,
} from '../rangeShape.js'
import { RFI, ALL_HAND_CLASSES, combosOf, coverageOf, openRange } from '../baselineCharts.js'

const dir = resolve(dirname(fileURLToPath(import.meta.url)), '../__fixtures__')
const read = (...p) => JSON.parse(readFileSync(resolve(dir, ...p), 'utf8'))
const baseline = read('baseline_charts.json')
const golden = read('expected', '_rangeShape.json')
const sessions = Object.fromEntries(
  readdirSync(resolve(dir, 'sessions')).filter((f) => f.endsWith('.json'))
    .map((f) => [f.replace('.json', ''), read('sessions', f)]),
)
const hands = readdirSync(resolve(dir, 'hands')).filter((f) => f.endsWith('.json')).sort()
  .map((f) => read('hands', f))
const entries = hands
  .map((h) => entryFromHand(h, sessions[h.sessionId], { userId: 'parity-user' }))
  .filter(Boolean)

describe('baseline charts', () => {
  it('data', () => {
    expect(ALL_HAND_CLASSES).toEqual(baseline.allHandClasses)
    for (const hc of ALL_HAND_CLASSES) expect(combosOf(hc)).toBe(baseline.combosPerClass[hc])
    for (const [pos, list] of Object.entries(baseline.rfi)) {
      expect([...RFI[pos]].sort()).toEqual(list)
      expect(coverageOf(RFI[pos])).toBeCloseTo(baseline.rfiCoveragePct[pos], 12)
    }
  })
  it('constants', () => {
    const c = baseline.shapeConstants
    expect(POSITIONS).toEqual(c.positions)
    expect([MIN_POSITION_SPOTS, MIN_CELL_SPOTS, CELL_DEVIATION_FREQ, MAX_CELLS])
      .toEqual([c.minPositionSpots, c.minCellSpots, c.cellDeviationFreq, c.maxCells])
  })
  it('openRange cases', () => {
    for (const c of golden.functionCases.openRange) {
      expect(openRange(c.posGroup).size, c.posGroup).toBe(c.size)
      expect(openRange(c.posGroup) === openRange('MP'), c.posGroup).toBe(c.sameAsMp)
    }
  })
  it('combosOf cases', () => {
    for (const c of golden.functionCases.combosOf) expect(combosOf(c.handClass)).toBe(c.result)
  })
})

// Goldens are written with sorted keys, which loses the Dart insertion order that decides
// tie order. These are the insertion orders from the generator's synthetic cases.
const INSERTION_ORDER = {
  missed_and_loose_btn: ['A5s', 'K9s', 'J6s', 'Q2o', '72o', 'AKs', 'T9s', '32o'],
  max_cells_truncation: [
    'AA', 'KK', 'QQ', 'JJ', 'TT', '99', '88', '77', '66', '55', '44',
    '72o', '83o', '92o', '73o', '82o', '62o', '52o', '42o', '32o', '93o',
  ],
  threshold_exactly_067: ['A5s', 'A4s', '72o', '83o'],
}
const ordered = (name, input) =>
  new Map((INSERTION_ORDER[name] ?? Object.keys(input)).map((k) => [k, input[k]]))

describe('range shape', () => {
  it('classifyCell cases', () => {
    for (const c of golden.functionCases.classifyCell) {
      expect(classifyCell({ inChart: c.inChart, agg: c.agg }), `${c.case}/${c.inChart}`).toBe(c.result)
    }
  })
  for (const c of golden.functionCases.analyzePosition) {
    it(`analyzePosition ${c.name}`, () => {
      expect(analyzePosition({ posGroup: c.posGroup, aggregates: ordered(c.name, c.input) })).toEqual(c.result)
    })
  }
  for (const m of golden.leakMultiplicities) {
    it(`generate x${m}`, () => {
      const replay = []
      for (let k = 0; k < m; k++) replay.push(...entries)
      const r = generate(replay)
      const g = golden.reports[`x${m}`]
      expect(r.positions).toEqual(g.positions)
      expect(r.sufficient).toEqual(g.sufficientPositions)
      expect(r.insufficient).toEqual(g.insufficientPositions)
    })
  }
})
