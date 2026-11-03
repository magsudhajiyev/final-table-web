// Port of poker_friend_app/lib/services/range_shape_service.dart (RangeShapeService):
// compares the player's actual first-in (RFI) ranges to the app's baseline open charts.
//
// Public API:
//   POSITIONS = ['EP','MP','CO','BTN','SB']   (BB has no open chart)
//   MIN_POSITION_SPOTS=20, MIN_CELL_SPOTS=2, CELL_DEVIATION_FREQ=0.67, MAX_CELLS=8
//   classifyCell({ inChart, agg }) -> 'alignedOpen'|'missed'|'loose'|'alignedFold'|'noData'
//   analyzePosition({ posGroup, aggregates }) -> PositionShape
//   rfiAggregates(entries, posGroup) -> Map<handClass, cell>   (cash + tournament merged)
//   generate(entries) -> { positions: PositionShape[], sufficient[], insufficient[] }
// Cell = { allIn, raise, call, fold, check, total } (rangeGrid.aggregateByHandClass cell).
// `aggregates` may be a Map or a plain object keyed by handClass. Prefer a Map: JS plain
// objects reorder integer-like keys ('22'..'99'), and Dart iterates in insertion order.
import { openRange, combosOf, ALL_HAND_CLASSES as ALL } from './baselineCharts.js'
import { dartSort } from './handUtils.js'

export const POSITIONS = ['EP', 'MP', 'CO', 'BTN', 'SB']
export const MIN_POSITION_SPOTS = 20
export const MIN_CELL_SPOTS = 2
export const CELL_DEVIATION_FREQ = 0.67
export const MAX_CELLS = 8

const cellTotal = (a) => a.allIn + a.raise + a.call + a.fold + a.check

export function classifyCell({ inChart, agg }) {
  if (agg == null || cellTotal(agg) < MIN_CELL_SPOTS) return 'noData'
  const total = cellTotal(agg)
  const openFreq = (agg.raise + agg.allIn) / total
  const foldFreq = agg.fold / total
  if (inChart) {
    if (foldFreq >= CELL_DEVIATION_FREQ) return 'missed'
    if (openFreq >= 0.5) return 'alignedOpen'
    return 'noData'
  }
  if (openFreq >= CELL_DEVIATION_FREQ) return 'loose'
  return 'alignedFold'
}

function entriesOf(aggregates) {
  return aggregates instanceof Map ? [...aggregates.entries()] : Object.entries(aggregates)
}

export function analyzePosition({ posGroup, aggregates }) {
  const chart = openRange(posGroup)
  const cells = entriesOf(aggregates)

  let spots = 0
  let opens = 0
  const missed = []
  const loose = []

  for (const [handClass, agg] of cells) {
    const total = cellTotal(agg)
    if (total === 0) continue
    const cellOpens = agg.raise + agg.allIn
    spots += total
    opens += cellOpens
    if (total < MIN_CELL_SPOTS) continue
    const inChart = chart.has(handClass)
    const openFreq = cellOpens / total
    const foldFreq = agg.fold / total
    if (inChart && foldFreq >= CELL_DEVIATION_FREQ) {
      missed.push({ handClass, spots: total, offActions: agg.fold })
    } else if (!inChart && openFreq >= CELL_DEVIATION_FREQ) {
      loose.push({ handClass, spots: total, offActions: cellOpens })
    }
  }

  dartSort(missed, (a, b) => b.offActions - a.offActions)
  dartSort(loose, (a, b) => b.offActions - a.offActions)

  let chartCombos = 0
  for (const hc of chart) chartCombos += combosOf(hc)

  return {
    posGroup,
    sampledSpots: spots,
    playerOpenFreq: spots === 0 ? 0 : opens / spots,
    chartOpenPct: chartCombos / 1326,
    sufficient: spots >= MIN_POSITION_SPOTS,
    hasDeviations: missed.length > 0 || loose.length > 0,
    missedOpens: missed.slice(0, MAX_CELLS),
    looseOpens: loose.slice(0, MAX_CELLS),
    aggregates: Object.fromEntries(cells),
    cellKinds: cellKinds(chart, aggregates),
  }
}

/** Paint class for every one of the 169 cells (for the mini grid). */
function cellKinds(chart, aggregates) {
  const get = aggregates instanceof Map ? (k) => aggregates.get(k) : (k) => aggregates[k]
  const out = {}
  for (const hc of ALL) out[hc] = classifyCell({ inChart: chart.has(hc), agg: get(hc) ?? null })
  return out
}

const ACTION_KEY = { allin: 'allIn', raise: 'raise', call: 'call', fold: 'fold', check: 'check' }

/**
 * RFI aggregates for one position group, cash + tournament merged, in first-seen order
 * (matches RangeShapeService.generate). `entries` are rangeGrid entries.
 */
export function rfiAggregates(entries, posGroup) {
  const merged = new Map()
  for (const e of entries) {
    if (e.scenario !== 'rfi' || e.posGroup !== posGroup) continue
    if (e.gameType !== 'cash' && e.gameType !== 'tournament') continue
    let c = merged.get(e.handClass)
    if (!c) {
      c = { allIn: 0, raise: 0, call: 0, fold: 0, check: 0, total: 0 }
      merged.set(e.handClass, c)
    }
    const key = ACTION_KEY[e.primaryAction]
    if (key) {
      c[key] += 1
      c.total += 1
    }
  }
  return merged
}

export function generate(entries) {
  const positions = POSITIONS.map((posGroup) =>
    analyzePosition({ posGroup, aggregates: rfiAggregates(entries, posGroup) }),
  )
  return {
    positions,
    sufficient: positions.filter((p) => p.sufficient).map((p) => p.posGroup),
    insufficient: positions.filter((p) => !p.sufficient).map((p) => p.posGroup),
  }
}
